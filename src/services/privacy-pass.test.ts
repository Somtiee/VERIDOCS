import "fake-indexeddb/auto";
import { deleteDB, openDB } from "idb";
import { inflateSync } from "node:zlib";
import { beforeEach, describe, expect, it } from "vitest";
import { DB_NAME, getCommitment, inventory, listActivity, closeLocalDatabase } from "@/repositories/db";
import { buildDisclosureJsonReport, renderDisclosurePdf } from "./disclosure-report";
import { deleteAllLocalData, seedDemoData } from "./demo";
import { exportIssuerPublicKey, importIssuerKey, setTrust } from "./issuers";
import { createPresentationFor, ensureCommitment, listPassCandidates, privacyPassStats, verifyPresentationText } from "./privacy-pass";

const NOW = new Date("2026-12-02T10:00:00Z");
const PICK = ["institution", "qualification"];

beforeEach(async () => {
  await deleteAllLocalData();
});

async function seeded() {
  const s = await seedDemoData(NOW);
  const [degree, transcript, cert, , job] = s.credentials;
  return { s, degree: degree.stored, transcript: transcript.stored, expired: cert.stored, untrusted: job.stored };
}

function pdfText(bytes: Uint8Array): string {
  const raw = Buffer.from(bytes).toString("latin1");
  let out = raw;
  for (const m of raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    try {
      out += inflateSync(Buffer.from(m[1], "latin1")).toString("latin1");
    } catch {
      /* not deflated */
    }
  }
  return out.replace(/<([0-9A-Fa-f]+)>/g, (_, hex: string) => (hex.length % 2 === 0 ? Buffer.from(hex, "hex").toString("latin1") : _));
}

// Each test seeds 4 organisations and 6 credentials (PDF rendering + ECDSA), so allow more than the 5 s default.
describe("PrivacyPass service", { timeout: 30_000 }, () => {
  it("lists local credentials with commitment status, and signs a commitment once", async () => {
    const { degree } = await seeded();
    const before = await listPassCandidates();
    expect(before).toHaveLength(6);
    expect(before.every((c) => c.commitment === null && c.canCommit)).toBe(true);
    const h1 = await ensureCommitment(degree.id, NOW);
    const h2 = await ensureCommitment(degree.id, NOW);
    expect(h2.commitment.id).toBe(h1.commitment.id);
    expect((await getCommitment(degree.id))?.commitment.root).toBe(h1.commitment.root);
    expect((await listActivity()).items.filter((e) => e.kind === "privacypass-committed")).toHaveLength(1);
    expect((await inventory()).commitments).toBe(1);
  });

  it("end-to-end: discloses two attributes, verified here and by an independent, empty browser", async () => {
    const { degree } = await seeded();
    await ensureCommitment(degree.id, NOW);
    const { text, presentation, attested } = await createPresentationFor(degree.id, PICK, NOW);
    expect(attested).toBe(true);
    expect(presentation.disclosures.map((d) => d.name)).toEqual(PICK);
    expect(text).not.toContain("Avery Quill");
    expect(text).not.toContain("First Class");

    // Issuer-side browser.
    const here = await verifyPresentationText(text, { now: NOW });
    expect(here.state).toBe("VERIFIED");

    // The activity log holds attribute names, never values.
    const created = (await listActivity()).items.find((e) => e.kind === "presentation-created");
    expect(created?.summary).toMatch(/Institution, Qualification/);
    expect(created?.summary).not.toMatch(/Northbridge|Bachelor/);

    // Independent verifier: a fresh browser with nothing but the public key file.
    const keyFile = await exportIssuerPublicKey(degree.issuerThumbprint);
    await deleteAllLocalData();
    const stranger = await verifyPresentationText(text, { now: NOW });
    expect(stranger.state).toBe("UNKNOWN");
    expect(stranger.issuer?.keySource).toBe("presentation");
    await importIssuerKey({ jwk: keyFile.jwk, name: keyFile.name, issuerId: keyFile.issuerId }, NOW);
    expect((await verifyPresentationText(text, { now: NOW })).state).toBe("UNTRUSTED_ISSUER");
    await setTrust(keyFile.thumbprint, "trusted", "Independent verifier decision", NOW);
    const independent = await verifyPresentationText(text, { now: NOW });
    expect(independent.state).toBe("VERIFIED");
    expect(independent.results.find((r) => r.layer === "status")?.code).toBe("STATUS_CURRENT");
    expect(independent.disclosed.map((d) => d.value)).toEqual(["Northbridge Institute of Technology (fictional)", "Bachelor of Science in Applied Computing"]);

    // Two days later the same presentation's status evidence is stale.
    const later = await verifyPresentationText(text, { now: new Date("2026-12-04T10:00:00Z") });
    expect(later.state).toBe("INDETERMINATE");
    expect(later.results.find((r) => r.layer === "status")?.code).toBe("STATUS_STALE");
  });

  it("revoked, expired and untrusted credentials keep their states through PrivacyPass", async () => {
    const { transcript, expired, untrusted } = await seeded();
    for (const [stored, state] of [
      [transcript, "REVOKED"],
      [expired, "EXPIRED"],
      [untrusted, "UNTRUSTED_ISSUER"],
    ] as const) {
      await ensureCommitment(stored.id, NOW);
      const { text, attested } = await createPresentationFor(stored.id, ["institution"], NOW);
      if (state === "REVOKED") expect(attested).toBe(false);
      expect((await verifyPresentationText(text, { now: NOW })).state, state).toBe(state);
    }
  });

  it("builds JSON and PDF evidence reports with limitations and only disclosed values", async () => {
    const { degree } = await seeded();
    await ensureCommitment(degree.id, NOW);
    const { text } = await createPresentationFor(degree.id, PICK, NOW);
    const rep = await verifyPresentationText(text, { now: NOW, requiredAttributes: ["institution", "graduation.year"] });
    const json = buildDisclosureJsonReport(rep);
    expect(json["@type"]).toBe("veridocs-disclosure-report/1");
    expect(json.id).toMatch(/^urn:uuid:/);
    expect(json.disclosed).toHaveLength(2);
    expect(json.disclosed.every((d) => d.inclusion === "valid")).toBe(true);
    expect(json.checks.map((c) => c.layer)).toEqual(["structure", "integrity", "authenticity", "trust", "validity", "status"]);
    expect(json.policy).toMatchObject({ satisfied: false, missing: ["graduation.year"] });
    expect(json.limitations.join(" ")).toMatch(/not zero-knowledge/);
    expect(JSON.stringify(json)).not.toContain("Avery Quill");
    const pdf = await renderDisclosurePdf(json);
    expect(Buffer.from(pdf.slice(0, 5)).toString()).toBe("%PDF-");
    const t = pdfText(pdf);
    expect(t).toContain("Selective disclosure report");
    expect(t).toContain("SYNTHETIC DEMO - NOT A STATEMENT OF AUTHENTICITY");
    expect(t).toContain("Northbridge Institute of Technology (fictional)");
    expect(t).not.toContain("Avery Quill");
  });

  it("counts real PrivacyPass activity for the dashboard", async () => {
    const { degree } = await seeded();
    expect((await privacyPassStats()).presentationsCreated).toBe(0);
    await ensureCommitment(degree.id, NOW);
    const { text } = await createPresentationFor(degree.id, PICK, NOW);
    await verifyPresentationText(text, { now: NOW });
    await verifyPresentationText("{", { now: NOW });
    const st = await privacyPassStats();
    expect(st).toMatchObject({ commitments: 1, presentationsCreated: 1, presentationsVerified: 2 });
    expect(st.verifiedOutcomes).toEqual({ VERIFIED: 1, INVALID: 1 });
  });

  it("migrates a version-2 database to version 3 without losing records", async () => {
    // A real older-version database file: close this page's connection and delete it first.
    await closeLocalDatabase();
    await deleteDB(DB_NAME);
    const v2 = await openDB(DB_NAME, 2, {
      upgrade(d) {
        for (const s of ["organizations", "issuers", "keys", "trust", "wallet"]) d.createObjectStore(s);
        const c = d.createObjectStore("credentials");
        c.createIndex("reference", "reference", { unique: true });
        c.createIndex("dedupeKey", "dedupeKey");
        d.createObjectStore("lifecycle").createIndex("credentialId", "credentialId");
        d.createObjectStore("activity").createIndex("at", "at");
      },
    });
    await v2.put("organizations", { marker: true }, "urn:uuid:00000000-0000-4000-8000-000000000000");
    v2.close();
    const inv = await inventory();
    expect(inv.organizations).toBe(1);
    expect(inv.commitments).toBe(0);
  });
});
