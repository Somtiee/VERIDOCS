import "fake-indexeddb/auto";
import { deleteDB, openDB } from "idb";
import { inflateSync } from "node:zlib";
import { beforeEach, describe, expect, it } from "vitest";
import { compilePolicy } from "@/domain/policy/engine";
import { POLICY_TEMPLATES } from "@/domain/policy/templates";
import { DB_NAME, __unsafeRawPut, inventory, listActivity, closeLocalDatabase } from "@/repositories/db";
import { deleteAllLocalData, seedDemoData } from "./demo";
import { buildPackage } from "./issuance";
import { setTrust } from "./issuers";
import { demoApplyPolicy, demoIssueDegree, demoRevoke, demoVerify, ensureDemoIssuer } from "./policy-demo";
import { buildPolicyJsonReport, renderPolicyPdf } from "./policy-report";
import { checkPolicy, evidenceFromPresentation, evidenceFromVerification, listPolicyChoices, loadPolicy, removePolicy, savePolicy, TemplateReadOnlyError, uniquePolicyId } from "./policies";
import { createPresentationFor, ensureCommitment, verifyPresentationText } from "./privacy-pass";
import { verifyCredential, verifyPackage } from "./verify";

const NOW = new Date("2026-12-04T09:00:00Z");

beforeEach(async () => {
  await deleteAllLocalData();
});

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

describe("PolicyEngine service", { timeout: 30_000 }, () => {
  it("educational demo: issue → verify → policy satisfied → revoke → policy not satisfied (state REVOKED, unchanged by policy)", async () => {
    const degree = await demoIssueDegree(NOW);
    const v1 = await demoVerify(degree, NOW);
    expect(v1.state).toBe("VERIFIED");
    const p1 = await demoApplyPolicy(degree, v1);
    expect(p1.evaluation.outcome).toBe("SATISFIED");
    expect(p1.evaluation.consistent).toBe(true);

    await demoRevoke(degree, new Date(NOW.getTime() + 60_000));
    const v2 = await demoVerify(degree, new Date(NOW.getTime() + 120_000));
    expect(v2.state).toBe("REVOKED");
    const p2 = await demoApplyPolicy(degree, v2);
    expect(p2.evaluation.outcome).toBe("NOT_SATISFIED");
    expect(p2.evaluation.evidence.find((e) => e.condition.type === "credential.notRevoked")).toMatchObject({ value: "F", code: "REVOKED" });
    expect(p2.subject.state).toBe("REVOKED");

    const kinds = (await listActivity()).items.map((e) => e.kind);
    expect(kinds.filter((k) => k === "policy-evaluated")).toHaveLength(2);
    const ev = (await listActivity()).items.find((e) => e.kind === "policy-evaluated")!;
    expect(ev.outcome).toBe("REVOKED");
    expect(ev.summary).toMatch(/verification state unchanged/);
  });

  it("re-running the demo reuses the trusted demo issuer", async () => {
    const a = await ensureDemoIssuer(NOW);
    const b = await ensureDemoIssuer(NOW);
    expect(b.issuer.thumbprint).toBe(a.issuer.thumbprint);
    expect((await inventory()).organizations).toBe(1);
  });

  it("evidence from real verifications: untrusted, unknown issuer, missing PDF and tampered credential", async () => {
    const s = await seedDemoData(NOW);
    const [degree, , , , job] = s.credentials;
    const academic = POLICY_TEMPLATES[0];
    const integrity = POLICY_TEMPLATES[4];
    const employment = POLICY_TEMPLATES[2];

    const withPdf = await verifyPackage(await buildPackage(degree.stored, true, NOW), degree.stored.credential, { now: NOW });
    expect((await checkPolicy(integrity, evidenceFromVerification(withPdf), { label: "deg", record: false })).evaluation.outcome).toBe("SATISFIED");
    const noPdf = await verifyCredential({ rawCredential: degree.stored.credential, now: NOW });
    const r = await checkPolicy(integrity, evidenceFromVerification(noPdf), { label: "deg", record: false });
    expect(r.evaluation.evidence.find((e) => e.condition.type === "document.fingerprint.valid")?.value).toBe("U");
    expect(r.evaluation.outcome).toBe("UNRESOLVED");

    const untrusted = await verifyPackage(await buildPackage(job.stored, true, NOW), job.stored.credential, { now: NOW });
    expect(untrusted.state).toBe("UNTRUSTED_ISSUER");
    expect((await checkPolicy(employment, evidenceFromVerification(untrusted), { label: "job", record: false })).evaluation.outcome).toBe("NOT_SATISFIED");
    await setTrust(s.issuers[3].thumbprint, "trusted", undefined, NOW);
    const nowTrusted = await verifyPackage(await buildPackage(job.stored, true, NOW), job.stored.credential, { now: NOW });
    expect((await checkPolicy(employment, evidenceFromVerification(nowTrusted), { label: "job", record: false })).evaluation.outcome).toBe("SATISFIED");

    const tampered = structuredClone(degree.stored.credential);
    tampered.credentialSubject.achievement.level = "Doctorate";
    const forged = await verifyCredential({ rawCredential: tampered, now: NOW });
    expect(forged.state).toBe("INVALID");
    const f = await checkPolicy(academic, evidenceFromVerification(forged), { label: "x", record: false });
    expect(f.evaluation.outcome).toBe("NOT_SATISFIED");
    expect(f.evaluation.evidence.filter((e) => e.origin === "claims").every((e) => e.value === "U")).toBe(true);
  });

  it("PrivacyPass presentations feed the attribute template; stale status leaves it UNRESOLVED", async () => {
    const s = await seedDemoData(NOW);
    const degree = s.credentials[0].stored;
    await ensureCommitment(degree.id, NOW);
    const { text } = await createPresentationFor(degree.id, ["institution", "qualification"], NOW);
    const pp = POLICY_TEMPLATES[3];
    const fresh = await verifyPresentationText(text, { now: NOW, record: false });
    expect(fresh.state).toBe("VERIFIED");
    expect((await checkPolicy(pp, evidenceFromPresentation(fresh), { label: "pp", record: false })).evaluation.outcome).toBe("SATISFIED");
    const { text: leaky } = await createPresentationFor(degree.id, ["institution", "qualification", "holder.studentId"], NOW);
    expect((await checkPolicy(pp, evidenceFromPresentation(await verifyPresentationText(leaky, { now: NOW, record: false })), { label: "pp", record: false })).evaluation.outcome).toBe("NOT_SATISFIED");
    // Verified two days later in an empty browser: attestation is stale → INDETERMINATE, policy UNRESOLVED.
    await deleteAllLocalData();
    const later = await verifyPresentationText(text, { now: new Date(NOW.getTime() + 2 * 86400000), record: false });
    const res = await checkPolicy(pp, evidenceFromPresentation(later), { label: "pp", record: false });
    expect(res.evaluation.evidence.find((e) => e.condition.type === "credential.notRevoked")?.value).toBe("U");
    expect(res.evaluation.outcome).not.toBe("SATISFIED");
  });

  it("saves, lists, loads and deletes policies; templates are read-only; ids never collide", async () => {
    const t = POLICY_TEMPLATES[1];
    await expect(savePolicy(t)).rejects.toBeInstanceOf(TemplateReadOnlyError);
    const id = await uniquePolicyId(t.name);
    expect(id).toBe("my-professional-certification-verification");
    const { issues } = await savePolicy({ ...t, id, name: "My cert check" }, { fromTemplate: t.id, now: NOW });
    expect(issues).toEqual([]);
    expect(await uniquePolicyId(t.name)).toBe(`${id}-2`);
    const choices = await listPolicyChoices();
    expect(choices.items.filter((c) => c.source === "saved").map((c) => c.id)).toEqual([id]);
    expect((await loadPolicy(id))?.name).toBe("My cert check");
    // Drafts with semantic issues may be saved and are reported back.
    const draft = await savePolicy({ ...t, id, nodes: [...t.nodes, { kind: "condition", id: "loose", condition: { type: "issuer.trusted", params: {} } }] });
    expect(draft.issues.map((i) => i.code)).toEqual(["DISCONNECTED"]);
    await removePolicy(id);
    expect(await loadPolicy(id)).toBeNull();
    expect((await listActivity()).items.map((e) => e.kind)).toEqual(expect.arrayContaining(["policy-saved", "policy-deleted"]));
  });

  it("reports a corrupted stored policy instead of trusting it", async () => {
    await __unsafeRawPut("policies", "bad", { policy: { format: "veridocs-policy/1", nodes: "nope" } });
    const r = await listPolicyChoices();
    expect(r.corrupted).toBe(1);
    expect(r.items.every((c) => c.source === "template")).toBe(true);
  });

  it("builds JSON and PDF policy reports with fingerprints, inputs, steps and limitations", async () => {
    const degree = await demoIssueDegree(NOW);
    const check = await demoApplyPolicy(degree, await demoVerify(degree, NOW));
    const json = await buildPolicyJsonReport(check, NOW);
    expect(json["@type"]).toBe("veridocs-policy-report/1");
    expect(json.id).toMatch(/^urn:uuid:/);
    expect(json.outcome).toBe("SATISFIED");
    expect(json.verificationState).toBe("VERIFIED");
    expect(json.fingerprints.policySha256).toMatch(/^[0-9a-f]{64}$/);
    expect(json.inputs.find((i) => i.description === "Valid issuer signature")).toMatchObject({ value: "TRUE", origin: "verification-engine", code: "SIGNATURE_VALID" });
    expect(json.limitations.join(" ")).toMatch(/performs no signature or hash verification/);
    expect(json.circuit.gateCount).toBe(compilePolicy(POLICY_TEMPLATES[0]).circuit!.gateCount);
    const pdf = await renderPolicyPdf(json);
    expect(Buffer.from(pdf.subarray(0, 5)).toString()).toBe("%PDF-");
    const txt = pdfText(pdf);
    expect(txt).toContain("Policy satisfied");
    expect(txt).toContain("SYNTHETIC DEMO");
  });

  it("migrates a version-3 database to version 4 without losing records", async () => {
    // A real older-version database file: close this page's connection and delete it first.
    await closeLocalDatabase();
    await deleteDB(DB_NAME);
    const v3 = await openDB(DB_NAME, 3, {
      upgrade(d) {
        for (const s of ["organizations", "issuers", "keys", "trust", "wallet", "commitments"]) d.createObjectStore(s);
        const c = d.createObjectStore("credentials");
        c.createIndex("reference", "reference", { unique: true });
        c.createIndex("dedupeKey", "dedupeKey");
        d.createObjectStore("lifecycle").createIndex("credentialId", "credentialId");
        d.createObjectStore("activity").createIndex("at", "at");
      },
    });
    await v3.put("commitments", { marker: true }, "urn:uuid:00000000-0000-4000-8000-000000000000");
    v3.close();
    const inv = await inventory();
    expect(inv.commitments).toBe(1);
    expect(inv.policies).toBe(0);
  });
});
