import "fake-indexeddb/auto";
import { inflateSync } from "node:zlib";
import { beforeEach, describe, expect, it } from "vitest";

/** Inflate FlateDecode streams and return all decoded text. */
function pdfText(bytes: Uint8Array): string {
  const buf = Buffer.from(bytes);
  const raw = buf.toString("latin1");
  let out = raw;
  const re = /stream\r?\n/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) {
    const start = m.index + m[0].length;
    const end = raw.indexOf("endstream", start);
    if (end < 0) break;
    try {
      out += inflateSync(buf.subarray(start, end)).toString("latin1");
    } catch {
      /* not a flate stream */
    }
  }
  return out;
}
import { encodeCsv } from "@/lib/csv";
import { deleteAllLocalData } from "./demo";
import { createIssuer, createOrganization, setTrust } from "./issuers";
import { issueCredential, revokeCredential } from "./issuance";
import { buildJsonReport, fingerprintInputs, renderReportPdf, REPORT_FORMAT } from "./reports";
import { verifyCredential } from "./verify";
import { batchVerifyText, exampleCsv, parseBatchIssueCsv, runBatchIssue, summariseBatch } from "./batch";
import { listActivity } from "./activity";

const NOW = new Date("2026-12-03T10:00:00Z");

async function setup(trusted = true) {
  const org = await createOrganization({ name: "Test University", domain: "test-university.example", kind: "university" }, NOW);
  const issuer = await createIssuer(org, NOW);
  if (trusted) await setTrust(issuer.thumbprint, "trusted", undefined, NOW);
  return { org, issuer };
}

beforeEach(async () => {
  await deleteAllLocalData();
});

describe("batchVerify", () => {
  it("verifies by credential id, by reference and by JSON (credential or package)", async () => {
    const { issuer } = await setup();
    const a = await issueCredential({ issuerThumbprint: issuer.thumbprint, template: "university-degree", subjectName: "Avery Q", values: { title: "BA History", level: "Bachelor", awardedOn: "2026-06-30" }, now: NOW });
    const b = await issueCredential({ issuerThumbprint: issuer.thumbprint, template: "course-completion", subjectName: "Kemi O", values: { title: "Crypto Workshop", hours: "24", awardedOn: "2026-07-15" }, now: NOW });

    const text = [
      a.stored.id,                                   // id
      `https://veridocs.vercel.app/verify#ref=${b.stored.reference}`, // QR link
      JSON.stringify(b.pkg),                          // package
      JSON.stringify(a.pkg.credential),               // credential
      "not-a-reference",                              // garbage
    ].join("\n");

    const items = await batchVerifyText(text, NOW);
    expect(items).toHaveLength(5);
    expect(items[0].source).toBe("id");
    expect(items[0].report?.state).toBe("VERIFIED");
    expect(items[1].source).toBe("reference");
    expect(items[1].report?.state).toBe("VERIFIED");
    expect(items[2].source).toBe("package");
    expect(items[2].report?.state).toBe("VERIFIED");
    expect(items[3].source).toBe("credential");
    // Credential-only JSON: key comes from the local directory, so trust and signature both pass.
    expect(items[3].report?.state).toBe("VERIFIED");
    expect(items[4].error).toMatch(/Not a credential id/);

    const counts = summariseBatch(items);
    expect(counts.VERIFIED + counts.UNKNOWN).toBe(4);
    expect(counts.ERROR).toBe(1);
  });

  it("reports REVOKED through a batch entry that resolves to a stored credential", async () => {
    const { issuer } = await setup();
    const a = await issueCredential({ issuerThumbprint: issuer.thumbprint, template: "university-degree", subjectName: "Robin V", values: { title: "BA Lit", level: "Bachelor", awardedOn: "2026-05-01" }, now: NOW });
    await revokeCredential(a.stored.id, "Test revoke", NOW);
    const items = await batchVerifyText(a.stored.id, NOW);
    expect(items[0].report?.state).toBe("REVOKED");
  });

  it("handles a JSON array payload too", async () => {
    const { issuer } = await setup();
    const a = await issueCredential({ issuerThumbprint: issuer.thumbprint, template: "university-degree", subjectName: "Jo", values: { title: "BA", level: "Bachelor", awardedOn: "2026-06-30" }, now: NOW });
    const items = await batchVerifyText(JSON.stringify([a.pkg, a.pkg.credential]), NOW);
    expect(items).toHaveLength(2);
    expect(items.every((x) => x.report?.state === "VERIFIED")).toBe(true);
  });
});

describe("batch issuance from CSV", () => {
  it("parses a template-specific CSV and reports row-level errors without discarding the whole file", async () => {
    const { issuer } = await setup();
    const csv = [
      "holder,title,level,fieldOfStudy,grade,awardedOn,validUntil",
      "Avery Quill,Bachelor of Arts,Bachelor,History,First,2026-06-30,",
      ",,Bachelor,History,First,not-a-date,", // bad holder, title, date
      "Robin,Bachelor of Arts,Bachelor,History,Upper,2026-06-30,",
    ].join("\r\n");
    const parsed = await parseBatchIssueCsv(csv, "university-degree");
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.errors).toHaveLength(1);
    expect(parsed.errors[0].row).toBe(3);

    const results = await runBatchIssue(parsed.rows, { template: "university-degree", issuerThumbprint: issuer.thumbprint, now: NOW });
    expect(results.filter((r) => r.ok)).toHaveLength(2);
    expect(results.every((r) => r.ok && r.credentialId?.startsWith("urn:uuid:"))).toBe(true);
  });

  it("missing required columns are rejected up front", async () => {
    await expect(parseBatchIssueCsv("holder,awardedOn\r\nA,2026-01-01\r\n", "university-degree")).rejects.toThrow(/Missing required columns/);
  });

  it("the example CSV is always parseable for every template", async () => {
    for (const t of ["university-degree", "academic-transcript", "professional-certification", "course-completion", "employment-verification"] as const) {
      const parsed = await parseBatchIssueCsv(exampleCsv(t), t);
      expect(parsed.errors).toEqual([]);
      expect(parsed.rows.length).toBeGreaterThan(0);
    }
  });

  it("strips formula-injection guards when reading cells back", async () => {
    const encoded = encodeCsv(["holder", "title", "awardedOn"], [{ holder: "=Spoof()", title: "Bachelor of Arts", awardedOn: "2026-06-30" }]);
    expect(encoded).toContain('"\'=Spoof()"'); // guard added
    // When read back we see the original value, not the guard:
    const parsed = await parseBatchIssueCsv(encoded.replace("holder,title,awardedOn", "holder,title,level,fieldOfStudy,grade,awardedOn,validUntil").replace("2026-06-30", "Bachelor,History,First,2026-06-30,"), "university-degree");
    expect(parsed.rows[0].holder).toBe("=Spoof()");
  });

  it("records an activity event per issued row", async () => {
    const { issuer } = await setup();
    const parsed = await parseBatchIssueCsv(exampleCsv("university-degree"), "university-degree");
    await runBatchIssue(parsed.rows, { template: "university-degree", issuerThumbprint: issuer.thumbprint, now: NOW });
    const log = await listActivity(100);
    const issued = log.items.filter((e) => e.kind === "credential-issued");
    expect(issued.length).toBe(parsed.rows.length);
  });
});

describe("reports", () => {
  it("builds a JSON report with a stable result id and inputs fingerprints", async () => {
    const { issuer } = await setup();
    const a = await issueCredential({ issuerThumbprint: issuer.thumbprint, template: "university-degree", subjectName: "Avery Q", values: { title: "BA History", level: "Bachelor", awardedOn: "2026-06-30" }, now: NOW });
    const report = await verifyCredential({ rawCredential: a.pkg.credential, document: a.stored.document, embeddedKey: a.pkg.issuerKey, lifecycle: a.pkg.lifecycle, now: NOW });
    const pkgText = JSON.stringify(a.pkg);
    const inputs = await fingerprintInputs(pkgText, a.stored.document);
    const json = await buildJsonReport(report, inputs);
    expect(json["@type"]).toBe(REPORT_FORMAT);
    expect(json.id).toMatch(/^urn:uuid:[0-9a-f-]{36}$/);
    expect(json.state).toBe("VERIFIED");
    expect(json.inputs.packageSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(json.inputs.documentSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(json.checks.map((c) => c.layer)).toEqual(["structure", "integrity", "authenticity", "trust", "validity", "status"]);
    expect(json.disclaimers.length).toBeGreaterThan(0);
  });

  it("renders a watermarked PDF report", async () => {
    const { issuer } = await setup();
    const a = await issueCredential({ issuerThumbprint: issuer.thumbprint, template: "university-degree", subjectName: "Avery Q", values: { title: "BA History", level: "Bachelor", awardedOn: "2026-06-30" }, now: NOW });
    const report = await verifyCredential({ rawCredential: a.pkg.credential, document: a.stored.document, now: NOW });
    const json = await buildJsonReport(report);
    const bytes = await renderReportPdf(json);
    const text = pdfText(bytes);
    expect(text.startsWith("%PDF-")).toBe(true);
    const hex = (s: string) => Buffer.from(s, "latin1").toString("hex").toUpperCase();
    expect(text).toContain(hex("SYNTHETIC / EDUCATIONAL"));
    expect(text).toContain(hex("SYNTHETIC DEMO - NOT A STATEMENT OF AUTHENTICITY"));
    expect(text).toContain(hex("VERIFICATION REPORT"));
  });
});
