import { describe, expect, it } from "vitest";
import { bytesToBase64Url, bytesToHex } from "@/lib/crypto/encoding";
import { generateIssuerKeyPair, randomUrnUuid } from "@/lib/crypto/keys";
import { LIFECYCLE_TYPE, type LifecycleRecord, proofOptionsFor, signCredential, signDocument } from "@/domain/credential/envelope";
import { type UnsignedCredential, VC_V2_CONTEXT, VERIDOCS_CONTEXT, VERIDOCS_PROFILE } from "@/domain/credential/schema";
import {
  attributesFromCredential,
  buildCommitmentTree,
  COMMITMENT_TYPE,
  createPresentation,
  DuplicateAttributeError,
  exposureSummary,
  type HolderCommitment,
  issueCommitment,
  leafData,
  MissingAttributeError,
  type Presentation,
  SD_LIMITATIONS,
  SD_VERSION,
  signStatusAttestation,
  TREE_ALGORITHM,
  verifyPresentation,
  type VerifyPresentationContext,
} from "./disclosure";
import { hashLeaf, inclusionPath, rootFromLeafHashes } from "./merkle";

const NOW = new Date("2026-12-02T10:00:00Z");
const ISSUER_ID = "https://northbridge-institute.example/issuers/demo";
const PICK = ["institution", "qualification"];

async function fixture(opts: { validUntil?: string } = {}) {
  const kp = await generateIssuerKeyPair();
  const unsigned: UnsignedCredential = {
    "@context": [VC_V2_CONTEXT, VERIDOCS_CONTEXT],
    id: randomUrnUuid(),
    type: ["VerifiableCredential", "VeridocsEducationalCredential"],
    profile: VERIDOCS_PROFILE,
    template: "university-degree",
    issuer: { id: ISSUER_ID, name: "Northbridge Institute of Technology (fictional)" },
    validFrom: "2026-06-30T00:00:00Z",
    validUntil: opts.validUntil ?? "2031-06-30T00:00:00Z",
    credentialSubject: {
      id: randomUrnUuid(),
      name: "Avery Quill (synthetic)",
      achievement: { kind: "degree", title: "Bachelor of Science in Applied Computing", level: "Bachelor", fieldOfStudy: "Applied Computing", grade: "First Class", awardedOn: "2026-06-30" },
    },
    version: 1,
    synthetic: true,
  };
  const credential = await signCredential(unsigned, kp.privateKey, kp.thumbprint, "2026-06-30T00:00:00Z");
  const holder = await issueCommitment({ credential, privateKey: kp.privateKey, issuerThumbprint: kp.thumbprint, now: new Date("2026-07-01T00:00:00Z") });
  const issuerKey = { jwk: kp.publicJwk, thumbprint: kp.thumbprint };
  const attest = (at = NOW) => signStatusAttestation({ credentialId: credential.id, issuerId: ISSUER_ID, issuerThumbprint: kp.thumbprint, privateKey: kp.privateKey, now: at });
  const present = async (names = PICK, extra: { attestationAt?: Date | null; revocations?: LifecycleRecord[] } = {}) =>
    createPresentation(holder, names, { issuerKey, attestation: extra.attestationAt === null ? undefined : await attest(extra.attestationAt ?? NOW), revocations: extra.revocations, now: NOW });
  const ctx = (trust: "trusted" | "untrusted" | "suspended" | null = "trusted", extra: Partial<VerifyPresentationContext> = {}): VerifyPresentationContext => ({
    now: NOW,
    lookupIssuer: async (tp) => (trust && tp === kp.thumbprint ? { publicJwk: kp.publicJwk, trust } : null),
    ...extra,
  });
  return { kp, credential, holder, issuerKey, attest, present, ctx };
}

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const layer = (rep: Awaited<ReturnType<typeof verifyPresentation>>, l: string) => rep.results.find((r) => r.layer === l)!;

describe("veridocs-sd/1 encoding", () => {
  it("reproduces the independently computed test vector (docs/PRIVACY_PASS.md §7)", async () => {
    let i = 0;
    const salt = () => bytesToBase64Url(new Uint8Array(16).fill(++i));
    const tree = await buildCommitmentTree(
      [
        { name: "holder.name", value: "Avery Quill (synthetic)" },
        { name: "holder.studentId", value: "urn:uuid:00000000-0000-4000-8000-000000000001" },
        { name: "institution", value: "Northbridge Institute of Technology (fictional)" },
        { name: "qualification", value: "Bachelor of Science in Applied Computing" },
        { name: "graduation.year", value: "2026" },
        { name: "classification", value: "First Class" },
      ],
      salt,
    );
    expect(tree.attributes.map((a) => a.name)).toEqual(["classification", "graduation.year", "holder.name", "holder.studentId", "institution", "qualification"]);
    expect(new TextDecoder().decode(leafData(tree.attributes[4]))).toBe('["veridocs-sd/1","BQUFBQUFBQUFBQUFBQUFBQ","institution","Northbridge Institute of Technology (fictional)"]');
    expect(bytesToHex(tree.leafHashes[4])).toBe("6d7253273d5c4fd6ffb31b3472865c42da99eaab80f55234e4b4c3238db19cbb");
    expect(bytesToHex(tree.leafHashes[5])).toBe("1ab9a0cff26a1a6d0ed2c1cf7e2a08cdfe8189899162b77c7392cae51f27368f");
    expect(tree.root).toBe("5550de65da561bcbefaecd28c6f52152c647ad59808fe879bea8bc8843fd2d8e");
    expect((await inclusionPath(4, tree.leafHashes)).map(bytesToHex)).toEqual([
      "1ab9a0cff26a1a6d0ed2c1cf7e2a08cdfe8189899162b77c7392cae51f27368f",
      "78c1a5b56b9ae25b91ec9e592cd3e1e6dcc386cac13dc6319846fec349f346cc",
    ]);
  });

  it("derives unique, sorted attributes from a credential and uses fresh 128-bit salts", async () => {
    const f = await fixture();
    const names = f.holder.attributes.map((a) => a.name);
    expect(names).toEqual([...names].sort());
    expect(new Set(names).size).toBe(names.length);
    expect(names).toEqual(expect.arrayContaining(["holder.name", "holder.studentId", "institution", "qualification", "graduation.year", "classification"]));
    expect(new Set(f.holder.attributes.map((a) => a.salt)).size).toBe(names.length);
    for (const a of f.holder.attributes) expect(a.salt).toMatch(/^[A-Za-z0-9_-]{22}$/);
    // Two commitments to the same credential use different salts and so different roots.
    const again = await issueCommitment({ credential: f.credential, privateKey: f.kp.privateKey, issuerThumbprint: f.kp.thumbprint, now: NOW });
    expect(again.commitment.root).not.toBe(f.holder.commitment.root);
    expect(f.holder.commitment).toMatchObject({ type: COMMITMENT_TYPE, sdVersion: SD_VERSION, treeAlgorithm: TREE_ALGORITHM, digestAlgorithm: "SHA-256", leafCount: names.length, synthetic: true });
  });

  it("disambiguates repeated detail labels before committing", async () => {
    const f = await fixture();
    const c = clone(f.credential);
    c.credentialSubject.achievement.details = [
      { label: "Module", value: "Algorithms — 72" },
      { label: "Module", value: "Applied Cryptography — 81" },
    ];
    const names = attributesFromCredential(c).map((a) => a.name);
    expect(names).toEqual(expect.arrayContaining(["detail:Module", "detail:Module #2"]));
  });
});

describe("selective disclosure: valid flow", () => {
  it("discloses only institution and qualification; an independent verifier with only the public key gets VERIFIED", async () => {
    const f = await fixture();
    const p = await f.present();
    const text = JSON.stringify(p);
    // Only the two chosen values and their salts are in the export.
    expect(p.disclosures.map((d) => d.name)).toEqual(["institution", "qualification"]);
    const disclosedText = JSON.stringify(p.disclosures);
    const shown = p.disclosures.map((d) => d.value).join("\n");
    for (const a of f.holder.attributes.filter((x) => !PICK.includes(x.name))) {
      // No undisclosed salt anywhere in the export.
      expect(text).not.toContain(a.salt);
      // No undisclosed value in the disclosures, unless it is literally part of a disclosed value
      // (e.g. "Applied Computing" inside the title). Validity dates in the signed envelope can
      // still coincide with the award date: that leak is documented in SD_LIMITATIONS.
      if (!shown.includes(a.value)) expect(disclosedText).not.toContain(a.value);
    }
    expect(text).not.toContain("Avery Quill");
    expect(text).not.toContain("First Class");
    expect(text).not.toContain(f.credential.credentialSubject.id);

    const rep = await verifyPresentation(text, f.ctx());
    expect(rep.state).toBe("VERIFIED");
    expect(rep.results.every((r) => r.outcome === "pass")).toBe(true);
    expect(layer(rep, "status").code).toBe("STATUS_CURRENT");
    expect(rep.disclosed.map((d) => [d.label, d.value])).toEqual([
      ["Institution", "Northbridge Institute of Technology (fictional)"],
      ["Qualification", "Bachelor of Science in Applied Computing"],
    ]);
    expect(rep.withheldCount).toBe(f.holder.attributes.length - 2);
    expect(rep.presentationSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(rep.issuer).toMatchObject({ trust: "trusted", keySource: "directory" });
  });

  it("verifies every attribute disclosed one at a time", async () => {
    const f = await fixture();
    for (const a of f.holder.attributes) {
      const rep = await verifyPresentation(await f.present([a.name]), f.ctx());
      expect(rep.state, a.name).toBe("VERIFIED");
    }
  });

  it("refuses to present attributes that are not committed (missing attributes)", async () => {
    const f = await fixture();
    await expect(f.present(["institution", "nationalId"])).rejects.toBeInstanceOf(MissingAttributeError);
    await expect(f.present([])).rejects.toThrow(/at least one/);
  });

  it("reports missing required attributes as policy, separately from the state", async () => {
    const f = await fixture();
    const rep = await verifyPresentation(await f.present(), f.ctx("trusted", { requiredAttributes: ["institution", "graduation.year"] }));
    expect(rep.state).toBe("VERIFIED");
    expect(rep.policy).toEqual({ required: ["institution", "graduation.year"], missing: ["graduation.year"], satisfied: false });
  });
});

describe("selective disclosure: attacks and failures", () => {
  it("modified disclosed attribute → INVALID (root mismatch)", async () => {
    const f = await fixture();
    const p = clone(await f.present());
    p.disclosures[1].value = "Master of Science in Applied Computing";
    const rep = await verifyPresentation(p, f.ctx());
    expect(rep.state).toBe("INVALID");
    expect(layer(rep, "integrity")).toMatchObject({ outcome: "fail", code: "ROOT_MISMATCH" });
    expect(layer(rep, "authenticity").outcome).toBe("pass"); // the envelope itself is untouched
  });

  it("modified salt or swapped value between disclosures → INVALID", async () => {
    const f = await fixture();
    const p = clone(await f.present());
    p.disclosures[0].salt = "A".repeat(22);
    expect((await verifyPresentation(p, f.ctx())).state).toBe("INVALID");
    const q = clone(await f.present());
    [q.disclosures[0].value, q.disclosures[1].value] = [q.disclosures[1].value, q.disclosures[0].value];
    expect((await verifyPresentation(q, f.ctx())).state).toBe("INVALID");
  });

  it("invalid Merkle paths (short, long, altered sibling, wrong index) → INVALID", async () => {
    const f = await fixture();
    const base = await f.present();
    const short = clone(base);
    short.disclosures[0].path.pop();
    expect(layer(await verifyPresentation(short, f.ctx()), "integrity").code).toBe("MERKLE_PATH_INVALID");
    const long = clone(base);
    long.disclosures[0].path.push(long.disclosures[0].path[0]);
    expect(layer(await verifyPresentation(long, f.ctx()), "integrity").code).toBe("MERKLE_PATH_INVALID");
    const altered = clone(base);
    altered.disclosures[0].path[0] = "0".repeat(64);
    expect(layer(await verifyPresentation(altered, f.ctx()), "integrity").code).toBe("ROOT_MISMATCH");
    const moved = clone(base);
    moved.disclosures[0].index -= 1;
    const rep = await verifyPresentation(moved, f.ctx());
    expect(rep.state).toBe("INVALID");
    expect(layer(rep, "integrity").outcome).toBe("fail");
  });

  it("index outside the signed tree → INVALID", async () => {
    const f = await fixture();
    const p = clone(await f.present(["qualification"]));
    p.disclosures[0].index = p.commitment.leafCount;
    expect(layer(await verifyPresentation(p, f.ctx()), "structure").code).toBe("INDEX_OUT_OF_RANGE");
  });

  it("forged commitment root (attacker rebuilds the tree) → INVALID at the signature", async () => {
    const f = await fixture();
    const forgedAttrs = f.holder.attributes.map((a) => (a.name === "classification" ? { ...a, value: "First Class with Distinction" } : a));
    const lh = await Promise.all(forgedAttrs.map((a) => hashLeaf(leafData(a))));
    const p = clone(await f.present(["classification"]));
    const target = forgedAttrs.find((a) => a.name === "classification")!;
    p.commitment.root = bytesToHex(await rootFromLeafHashes(lh));
    p.disclosures[0] = { ...target, path: (await inclusionPath(target.index, lh)).map(bytesToHex) };
    const rep = await verifyPresentation(p, f.ctx());
    expect(layer(rep, "integrity").outcome).toBe("pass"); // consistent with the forged root…
    expect(layer(rep, "authenticity")).toMatchObject({ outcome: "fail", code: "SIGNATURE_MISMATCH" }); // …which the issuer never signed
    expect(rep.state).toBe("INVALID");
  });

  it("incorrect signatures → INVALID; attacker-signed envelope under their own key → UNKNOWN, never VERIFIED", async () => {
    const f = await fixture();
    const p = clone(await f.present());
    p.commitment.proof.proofValue = (p.commitment.proof.proofValue[0] === "A" ? "B" : "A") + p.commitment.proof.proofValue.slice(1);
    expect(layer(await verifyPresentation(p, f.ctx()), "authenticity").code).toBe("SIGNATURE_MISMATCH");

    // Signed by another key while claiming the issuer's key id.
    const attacker = await generateIssuerKeyPair();
    const { proof: _proof, ...unsigned } = clone(f.holder.commitment);
    void _proof;
    const claimed = await signDocument(unsigned, attacker.privateKey, proofOptionsFor(ISSUER_ID, f.kp.thumbprint, unsigned.createdAt));
    const q = clone(await f.present());
    q.commitment = claimed as Presentation["commitment"];
    const rq = await verifyPresentation(q, f.ctx());
    expect(rq.state).toBe("INVALID");
    expect(layer(rq, "authenticity").code).toBe("SIGNATURE_MISMATCH");

    // Fully self-consistent forgery under the attacker's own key.
    const own = await signDocument(unsigned, attacker.privateKey, proofOptionsFor(ISSUER_ID, attacker.thumbprint, unsigned.createdAt));
    const s = clone(await f.present());
    s.commitment = own as Presentation["commitment"];
    s.issuerKey = { jwk: attacker.publicJwk, thumbprint: attacker.thumbprint };
    delete (s.statusEvidence as { attestation?: unknown }).attestation;
    const rs = await verifyPresentation(s, f.ctx());
    expect(layer(rs, "authenticity").outcome).toBe("pass");
    expect(rs.issuer?.keySource).toBe("presentation");
    expect(rs.state).toBe("UNKNOWN");
  });

  it("duplicate leaves: the builder rejects duplicate names; verifiers reject repeated disclosures", async () => {
    await expect(
      buildCommitmentTree([
        { name: "institution", value: "A (fictional)" },
        { name: "institution", value: "B (fictional)" },
      ]),
    ).rejects.toBeInstanceOf(DuplicateAttributeError);

    const f = await fixture();
    const p = clone(await f.present(["institution"]));
    p.disclosures.push(clone(p.disclosures[0]));
    expect(layer(await verifyPresentation(p, f.ctx()), "structure").code).toBe("DUPLICATE_DISCLOSURE");
  });

  it("duplicate names committed by a misbehaving issuer are rejected when both are disclosed", async () => {
    const f = await fixture();
    // Build a tree with two "classification" leaves by hand (the real builder refuses to).
    const attrs = [
      { index: 0, name: "classification", value: "Third Class", salt: "AQEBAQEBAQEBAQEBAQEBAQ" },
      { index: 1, name: "classification", value: "First Class", salt: "AgICAgICAgICAgICAgICAg" },
      { index: 2, name: "institution", value: "Northbridge Institute of Technology (fictional)", salt: "AwMDAwMDAwMDAwMDAwMDAw" },
    ];
    const lh = await Promise.all(attrs.map((a) => hashLeaf(leafData(a))));
    const { proof: _p, ...unsigned } = clone(f.holder.commitment);
    void _p;
    const env = await signDocument({ ...unsigned, leafCount: 3, root: bytesToHex(await rootFromLeafHashes(lh)) }, f.kp.privateKey, proofOptionsFor(ISSUER_ID, f.kp.thumbprint, unsigned.createdAt));
    const evil: HolderCommitment = { ...f.holder, commitment: env as HolderCommitment["commitment"], attributes: attrs };
    const p = clone(await createPresentation(evil, ["institution"], { issuerKey: f.issuerKey, now: NOW }));
    p.disclosures = await Promise.all([0, 1].map(async (i) => ({ ...attrs[i], path: (await inclusionPath(i, lh)).map(bytesToHex) })));
    const rep = await verifyPresentation(p, f.ctx());
    expect(rep.state).toBe("INVALID");
    expect(layer(rep, "structure").code).toBe("DUPLICATE_ATTRIBUTE");
  });

  it("disclosures out of committed order → INVALID", async () => {
    const f = await fixture();
    const p = clone(await f.present());
    // Keep the values, swap which leaf each claims to be.
    const [a, b] = p.disclosures;
    p.disclosures = [{ ...a, index: b.index }, { ...b, index: a.index }];
    expect(layer(await verifyPresentation(p, f.ctx()), "structure").code).toBe("ORDER_INCONSISTENT");
  });

  it("malformed proof packages → INVALID with a precise reason", async () => {
    const f = await fixture();
    const good = await f.present();
    const cases: [string, unknown, RegExp][] = [
      ["not JSON", "{oops", /NOT_JSON/],
      ["wrong format", { ...clone(good), format: "veridocs-sd-presentation/9" }, /SCHEMA/],
      ["undisclosed attributes smuggled in", { ...clone(good), attributes: f.holder.attributes }, /SCHEMA/],
      ["missing salt", (() => { const p = clone(good) as unknown as { disclosures: Record<string, unknown>[] }; delete p.disclosures[0].salt; return p; })(), /SCHEMA/],
      ["non-hex path", (() => { const p = clone(good); p.disclosures[0].path[0] = "zz"; return p; })(), /SCHEMA/],
      ["no disclosures", { ...clone(good), disclosures: [] }, /SCHEMA/],
      ["leafCount 0", (() => { const p = clone(good); p.commitment.leafCount = 0; return p; })(), /SCHEMA/],
      ["not synthetic", (() => { const p = clone(good) as unknown as { commitment: Record<string, unknown> }; p.commitment.synthetic = false; return p; })(), /SCHEMA/],
    ];
    for (const [label, input, code] of cases) {
      const rep = await verifyPresentation(typeof input === "string" ? input : JSON.stringify(input), f.ctx());
      expect(rep.state, label).toBe("INVALID");
      expect(layer(rep, "structure").code, label).toMatch(code);
    }
    expect(layer(await verifyPresentation("x".repeat(600_000), f.ctx()), "structure").code).toBe("TOO_LARGE");
  });

  it("untrusted, suspended and unknown issuers", async () => {
    const f = await fixture();
    const p = await f.present();
    expect((await verifyPresentation(p, f.ctx("untrusted"))).state).toBe("UNTRUSTED_ISSUER");
    expect((await verifyPresentation(p, f.ctx("suspended"))).state).toBe("UNTRUSTED_ISSUER");
    const unknown = await verifyPresentation(p, f.ctx(null));
    expect(unknown.state).toBe("UNKNOWN");
    expect(unknown.issuer?.keySource).toBe("presentation");
  });

  it("expired credential → EXPIRED", async () => {
    const f = await fixture({ validUntil: "2026-11-30T00:00:00Z" });
    const rep = await verifyPresentation(await f.present(), f.ctx());
    expect(rep.state).toBe("EXPIRED");
    expect(layer(rep, "validity").code).toBe("EXPIRED");
  });
});

describe("revocation evidence freshness", () => {
  it("stale attestation → INDETERMINATE (STATUS_STALE), never VERIFIED", async () => {
    const f = await fixture();
    const rep = await verifyPresentation(await f.present(PICK, { attestationAt: new Date("2026-11-29T10:00:00Z") }), f.ctx());
    expect(layer(rep, "status")).toMatchObject({ outcome: "unavailable", code: "STATUS_STALE" });
    expect(rep.state).toBe("INDETERMINATE");
    expect(rep.notes.status).toMatch(/stale/i);
  });

  it("verifier can set a stricter or looser freshness limit", async () => {
    const f = await fixture();
    const p = await f.present(PICK, { attestationAt: new Date("2026-12-02T08:00:00Z") });
    expect((await verifyPresentation(p, f.ctx("trusted", { maxStatusAgeMs: 60 * 60 * 1000 }))).state).toBe("INDETERMINATE");
    expect((await verifyPresentation(p, f.ctx("trusted", { maxStatusAgeMs: 7 * 86_400_000 }))).state).toBe("VERIFIED");
  });

  it("no status evidence → INDETERMINATE (STATUS_UNKNOWN), unless the issuer's own records are local", async () => {
    const f = await fixture();
    const p = await f.present(PICK, { attestationAt: null });
    const rep = await verifyPresentation(p, f.ctx());
    expect(layer(rep, "status").code).toBe("STATUS_UNKNOWN");
    expect(rep.state).toBe("INDETERMINATE");
    const local = await verifyPresentation(p, f.ctx("trusted", { issuerRecordsLocal: async () => true }));
    expect(layer(local, "status").code).toBe("ISSUER_RECORDS_LOCAL");
    expect(local.state).toBe("VERIFIED");
  });

  it("a signed revocation record (in the presentation or local) → REVOKED, even with a fresh attestation", async () => {
    const f = await fixture();
    const rev = (await signDocument(
      { type: LIFECYCLE_TYPE, id: randomUrnUuid(), recordType: "revocation" as const, credentialId: f.credential.id, issuer: ISSUER_ID, createdAt: "2026-12-01T00:00:00Z", reason: "Issued in error (demo)", synthetic: true as const },
      f.kp.privateKey,
      proofOptionsFor(ISSUER_ID, f.kp.thumbprint, "2026-12-01T00:00:00Z"),
    )) as LifecycleRecord;
    expect((await verifyPresentation(await f.present(PICK, { revocations: [rev] }), f.ctx())).state).toBe("REVOKED");
    const viaLocal = await verifyPresentation(await f.present(), f.ctx("trusted", { localLifecycle: async () => [rev] }));
    expect(viaLocal.state).toBe("REVOKED");
    expect(viaLocal.status.source).toBe("revocation-record");
  });

  it("ignores forged, unrelated or future-dated status evidence", async () => {
    const f = await fixture();
    const attacker = await generateIssuerKeyPair();
    const forged = await signStatusAttestation({ credentialId: f.credential.id, issuerId: ISSUER_ID, issuerThumbprint: f.kp.thumbprint, privateKey: attacker.privateKey, now: NOW });
    const other = await signStatusAttestation({ credentialId: randomUrnUuid(), issuerId: ISSUER_ID, issuerThumbprint: f.kp.thumbprint, privateKey: f.kp.privateKey, now: NOW });
    const future = await f.attest(new Date("2026-12-03T10:00:00Z"));
    for (const a of [forged, other, future]) {
      const p = clone(await f.present(PICK, { attestationAt: null }));
      p.statusEvidence.attestation = a;
      const rep = await verifyPresentation(p, f.ctx());
      expect(rep.state).toBe("INDETERMINATE");
      expect(rep.status.ignored).toBe(1);
    }
  });
});

describe("exposure summary and limitations", () => {
  it("lists what is always revealed, including correlation handles", async () => {
    const f = await fixture();
    const s = exposureSummary(f.holder, PICK, f.kp.thumbprint);
    expect(s.disclosed.map((d) => d.label)).toEqual(["Institution", "Qualification"]);
    expect(s.withheld.length).toBe(s.total - 2);
    const labels = s.alwaysRevealed.map((x) => x.label);
    expect(labels).toEqual(expect.arrayContaining(["Issuer", "Credential id", "Commitment root", "Committed attributes", "Leaf positions"]));
    expect(s.alwaysRevealed.find((x) => x.label === "Commitment root")?.why).toMatch(/correlation/);
  });

  it("states that this is not zero-knowledge and not proof of the presenter's identity", () => {
    const text = SD_LIMITATIONS.join(" ");
    expect(text).toMatch(/not zero-knowledge/);
    expect(text).toMatch(/does not show that the person presenting/);
    expect(text).toMatch(/linkable/);
  });
});
