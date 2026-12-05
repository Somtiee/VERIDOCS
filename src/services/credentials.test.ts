import "fake-indexeddb/auto";
import { inflateSync } from "node:zlib";
import { beforeEach, describe, expect, it } from "vitest";
import { canonicalize } from "@/lib/crypto/canonical";
import { base64UrlToBytes, bytesToBase64Url } from "@/lib/crypto/encoding";
import { generateIssuerKeyPair, importPublicJwk, InvalidPublicKeyError, jwkThumbprint } from "@/lib/crypto/keys";
import { MalformedPackageError, parsePackage, parseReference, qrPayload, signingInput } from "@/domain/credential/envelope";
import {
  __unsafeRawPut,
  CorruptedRecordError,
  DuplicateCredentialError,
  findByReference,
  getCredential,
  getPrivateKey,
  inventory,
  listCredentials,
  listIssuers,
} from "@/repositories/db";
import { deleteAllLocalData, seedDemoData } from "./demo";
import { createIssuer, createOrganization, exportIssuerPublicKey, importIssuerKey, setTrust } from "./issuers";
import { buildPackage, historyOf, issueCredential, renewCredential, revokeCredential } from "./issuance";
import { verifyCredential, verifyPackage } from "./verify";
import { addPackageToWallet, importPackageText } from "./wallet";
import { renderCertificatePdf, WATERMARK } from "./pdf";

const NOW = new Date("2026-12-02T10:00:00Z");

async function setup(trusted = true) {
  const org = await createOrganization({ name: "Test University", domain: "test-university.example", kind: "university" }, NOW);
  const issuer = await createIssuer(org, NOW);
  if (trusted) await setTrust(issuer.thumbprint, "trusted", undefined, NOW);
  const issued = await issueCredential({
    issuerThumbprint: issuer.thumbprint,
    template: "university-degree",
    subjectName: "Robin Vale",
    values: { title: "Bachelor of Arts in History", level: "Bachelor", fieldOfStudy: "History", grade: "Upper Second", awardedOn: "2026-11-01" },
    validUntil: "2031-12-02",
    now: NOW,
  });
  return { org, issuer, ...issued };
}

/** Decompresses every FlateDecode stream in a PDF and returns raw + decoded text. */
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

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

beforeEach(async () => {
  await deleteAllLocalData();
});

describe("keys", () => {
  it("generates non-extractable P-256 private keys that cannot be exported", async () => {
    const kp = await generateIssuerKeyPair();
    expect(kp.privateKey.extractable).toBe(false);
    expect(kp.privateKey.algorithm).toMatchObject({ name: "ECDSA", namedCurve: "P-256" });
    await expect(crypto.subtle.exportKey("jwk", kp.privateKey)).rejects.toThrow();
    expect(kp.publicJwk).not.toHaveProperty("d");
    expect(kp.thumbprint).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("computes RFC 7638 thumbprints over exactly {crv,kty,x,y}", async () => {
    const kp = await generateIssuerKeyPair();
    const expected = bytesToBase64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`{"crv":"P-256","kty":"EC","x":"${kp.publicJwk.x}","y":"${kp.publicJwk.y}"}`))));
    expect(await jwkThumbprint(kp.publicJwk)).toBe(expected);
  });

  it("rejects invalid public keys", async () => {
    const kp = await generateIssuerKeyPair();
    const bad = [
      { ...kp.publicJwk, crv: "P-384" },
      { ...kp.publicJwk, kty: "RSA" },
      { kty: "EC", crv: "P-256", x: kp.publicJwk.x },
      { ...kp.publicJwk, x: "short" },
      { ...kp.publicJwk, d: kp.publicJwk.x },
      { ...kp.publicJwk, y: bytesToBase64Url(new Uint8Array(32).fill(7)) }, // off-curve point
      "not a key",
    ];
    for (const b of bad) await expect(importPublicJwk(b)).rejects.toBeInstanceOf(InvalidPublicKeyError);
  });
});

describe("issuance", () => {
  it("issues a signed credential with fingerprint, reference, timestamps and a PDF", async () => {
    const { stored, pkg } = await setup();
    const c = stored.credential;
    expect(c.id).toMatch(/^urn:uuid:[0-9a-f-]{36}$/);
    expect(c.reference).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(c.proof.proofValue).toMatch(/^[A-Za-z0-9_-]{86}$/);
    expect(c.proof.created).toBe("2026-12-02T10:00:00Z");
    expect(c.documentFingerprint?.byteLength).toBe(stored.document!.byteLength);
    expect(c.credentialSubject.name).toBe("Robin Vale (synthetic)");
    expect(pkg.document?.mediaType).toBe("application/pdf");
    expect(JSON.stringify(pkg)).not.toMatch(/"d":/);
  });

  it("produces a watermarked PDF with only the opaque reference in the QR", async () => {
    const { stored } = await setup();
    const text = pdfText(stored.document!);
    // pdf-lib writes standard-font text as hex glyph strings: search for the hex encoding.
    const hex = (s: string) => Buffer.from(s, "latin1").toString("hex").toUpperCase();
    expect(text.startsWith("%PDF-")).toBe(true);
    expect(text).toContain(hex(WATERMARK));
    expect(text).toContain(hex(`ref ${stored.reference}`));
    expect(text).not.toContain(hex(stored.credential.documentFingerprint!.digestHex));
    expect(text).not.toContain(stored.credential.documentFingerprint!.digestHex);
    expect(text).not.toContain(stored.credential.proof.proofValue);
    // No hard-coded public domain: the deployment's own origin is used.
    expect(qrPayload(stored.reference, "https://demo.veridocs.example/some/path")).toBe(`https://demo.veridocs.example/verify#ref=${stored.reference}`);
    const payload = qrPayload(stored.reference);
    expect(payload).toBe(`http://localhost:3000/verify#ref=${stored.reference}`);
    expect(payload).not.toContain("vercel.app");
    expect(payload).not.toMatch(/Robin|Vale|History|Upper/i);
    expect(parseReference(payload)).toBe(stored.reference);
  });

  it("renders deterministically, so the fingerprint is reproducible", async () => {
    const { stored } = await setup();
    const { proof: _p, documentFingerprint: _d, ...draft } = stored.credential;
    void _p;
    void _d;
    const again = await renderCertificatePdf({ credential: draft, reference: stored.reference, issuedAt: stored.credential.proof.created });
    expect(Buffer.from(again).equals(Buffer.from(stored.document!))).toBe(true);
  });

  it("rejects duplicate credentials unless explicitly allowed; never reuses ids", async () => {
    const { issuer } = await setup();
    const values = { title: "Bachelor of Arts in History", level: "Bachelor", fieldOfStudy: "History", grade: "Upper Second", awardedOn: "2026-11-01" };
    await expect(issueCredential({ issuerThumbprint: issuer.thumbprint, template: "university-degree", subjectName: "Robin Vale", values, now: NOW })).rejects.toBeInstanceOf(DuplicateCredentialError);
    const dup = await issueCredential({ issuerThumbprint: issuer.thumbprint, template: "university-degree", subjectName: "Robin Vale", values, allowDuplicate: true, now: NOW });
    const ids = (await listCredentials()).items.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain(dup.stored.id);
  });

  it("supports all five templates", async () => {
    const r = await seedDemoData(NOW);
    expect(new Set(r.credentials.map((c) => c.stored.template))).toEqual(
      new Set(["university-degree", "academic-transcript", "professional-certification", "course-completion", "employment-verification"]),
    );
  });
});

describe("verification", () => {
  it("VERIFIED: valid signature, trusted issuer, document intact, in date", async () => {
    const { pkg } = await setup();
    const r = await verifyPackage(pkg, clone(pkg.credential), { now: NOW });
    expect(r.state).toBe("VERIFIED");
    expect(r.results.every((x) => x.outcome === "pass")).toBe(true);
  });

  it("INVALID: a modified signed claim breaks the signature", async () => {
    const { pkg } = await setup();
    const raw = clone(pkg.credential);
    raw.credentialSubject.achievement.grade = "First Class";
    const r = await verifyPackage(pkg, raw, { now: NOW });
    expect(r.state).toBe("INVALID");
    expect(r.results.find((x) => x.layer === "authenticity")?.code).toBe("SIGNATURE_MISMATCH");
  });

  it("INVALID: a swapped proof timestamp is covered by the signature", async () => {
    const { pkg } = await setup();
    const raw = clone(pkg.credential);
    raw.proof.created = "2020-01-01T00:00:00Z";
    expect((await verifyPackage(pkg, raw, { now: NOW })).state).toBe("INVALID");
  });

  it("INVALID: a corrupted signature value", async () => {
    const { pkg } = await setup();
    const raw = clone(pkg.credential);
    const sig = base64UrlToBytes(raw.proof.proofValue);
    sig[10] ^= 0xff;
    raw.proof.proofValue = bytesToBase64Url(sig);
    expect((await verifyPackage(pkg, raw, { now: NOW })).state).toBe("INVALID");
  });

  it("INVALID: a modified PDF fails the document fingerprint", async () => {
    const { pkg, stored } = await setup();
    const doc = new Uint8Array(stored.document!);
    doc[doc.length - 20] ^= 0x01;
    const r = await verifyPackage(pkg, clone(pkg.credential), { document: doc, now: NOW });
    expect(r.state).toBe("INVALID");
    expect(r.results.find((x) => x.layer === "integrity")?.code).toBe("DOCUMENT_MISMATCH");
  });

  it("INVALID: unknown members are rejected (nothing rides along unsigned)", async () => {
    const { pkg } = await setup();
    const raw = { ...clone(pkg.credential), extra: "smuggled" };
    expect((await verifyCredential({ rawCredential: raw, now: NOW })).state).toBe("INVALID");
  });

  it("UNKNOWN: a valid signature from a key that is not in the directory", async () => {
    const { pkg } = await setup();
    await deleteAllLocalData();
    const r = await verifyPackage(pkg, clone(pkg.credential), { now: NOW });
    expect(r.results.find((x) => x.layer === "authenticity")?.outcome).toBe("pass");
    expect(r.issuer?.keySource).toBe("package");
    expect(r.state).toBe("UNKNOWN");
  });

  it("UNKNOWN: a package carrying a key that does not match the proof's thumbprint", async () => {
    const { pkg } = await setup();
    await deleteAllLocalData();
    const other = await generateIssuerKeyPair();
    const r = await verifyPackage({ ...pkg, issuerKey: { jwk: other.publicJwk, thumbprint: other.thumbprint } }, clone(pkg.credential), { now: NOW });
    expect(r.results.find((x) => x.layer === "authenticity")?.outcome).toBe("unavailable");
    expect(r.state).toBe("UNKNOWN");
  });

  it("UNTRUSTED_ISSUER: self-generated keys are not trusted until the user decides", async () => {
    const { pkg, issuer } = await setup(false);
    expect((await verifyPackage(pkg, clone(pkg.credential), { now: NOW })).state).toBe("UNTRUSTED_ISSUER");
    await setTrust(issuer.thumbprint, "trusted", undefined, NOW);
    expect((await verifyPackage(pkg, clone(pkg.credential), { now: NOW })).state).toBe("VERIFIED");
    await setTrust(issuer.thumbprint, "suspended", undefined, NOW);
    expect((await verifyPackage(pkg, clone(pkg.credential), { now: NOW })).state).toBe("UNTRUSTED_ISSUER");
  });

  it("EXPIRED and NOT_YET_VALID follow the validity window", async () => {
    const { pkg } = await setup();
    expect((await verifyPackage(pkg, clone(pkg.credential), { now: new Date("2032-01-01T00:00:00Z") })).state).toBe("EXPIRED");
    const early = await verifyPackage(pkg, clone(pkg.credential), { now: new Date("2026-12-01T00:00:00Z") });
    expect(early.state).toBe("INVALID");
    expect(early.results.find((x) => x.layer === "validity")?.code).toBe("NOT_YET_VALID");
  });

  it("REVOKED: signed revocation records, both stored locally and carried in the package", async () => {
    const { stored } = await setup();
    await revokeCredential(stored.id, "Test revocation", NOW);
    const pkg = await buildPackage(stored, true, NOW);
    expect(pkg.lifecycle).toHaveLength(1);
    expect((await verifyPackage(pkg, clone(pkg.credential), { now: NOW })).state).toBe("REVOKED");
    // A fresh browser that only has the package still sees the signed revocation.
    await deleteAllLocalData();
    const r = await verifyPackage(pkg, clone(pkg.credential), { now: NOW });
    expect(r.lifecycle.revocation?.reason).toBe("Test revocation");
  });

  it("ignores forged or tampered lifecycle records", async () => {
    const { stored, pkg } = await setup();
    const attacker = await generateIssuerKeyPair();
    const forged = {
      type: "VeridocsLifecycleRecord",
      id: "urn:uuid:00000000-0000-4000-8000-000000000001",
      recordType: "revocation",
      credentialId: stored.id,
      issuer: stored.credential.issuer.id,
      createdAt: "2026-12-02T10:00:00Z",
      reason: "forged",
      synthetic: true,
      proof: { type: "VeridocsEcdsaP256JcsSignature", created: "2026-12-02T10:00:00Z", verificationMethod: `${stored.credential.issuer.id}#${attacker.thumbprint}`, proofPurpose: "assertionMethod", proofValue: "A".repeat(86) },
    };
    const r = await verifyCredential({ rawCredential: clone(pkg.credential), lifecycle: [forged], now: NOW });
    expect(r.state).toBe("VERIFIED");
    expect(r.lifecycle.ignored).toBe(1);

    const real = await revokeCredential(stored.id, "genuine", NOW);
    const tampered = { ...clone(real), id: "urn:uuid:00000000-0000-4000-8000-000000000003", credentialId: stored.id, reason: "edited after signing" };
    const r2 = await verifyCredential({ rawCredential: clone(pkg.credential), lifecycle: [tampered], now: NOW });
    expect(r2.state).toBe("REVOKED"); // the genuine local record still applies; the tampered copy is ignored
    expect(r2.lifecycle.ignored).toBe(1);
  });

  it("renewal links versions and marks the old version superseded (not revoked)", async () => {
    const { stored } = await setup();
    const renewed = await renewCredential(stored.id, { validUntil: "2035-01-01", now: NOW });
    expect(renewed.stored.credential.previousVersion).toBe(stored.id);
    expect(renewed.stored.credential.version).toBe(2);
    expect((await historyOf(renewed.stored.id)).map((c) => c.id)).toEqual([stored.id, renewed.stored.id]);
    const oldPkg = await buildPackage(stored, false, NOW);
    const r = await verifyPackage(oldPkg, clone(oldPkg.credential), { now: NOW });
    expect(r.state).toBe("VERIFIED");
    expect(r.results.find((x) => x.layer === "status")?.code).toBe("SUPERSEDED");
  });

  it("the signing input is exactly JCS(credential with proof minus proofValue)", async () => {
    const { stored } = await setup();
    const { proofValue: _v, ...opts } = stored.credential.proof;
    void _v;
    const { proof: _p, ...rest } = stored.credential;
    void _p;
    expect(new TextDecoder().decode(signingInput(stored.credential, opts))).toBe(canonicalize({ ...rest, proof: opts }));
  });
});

describe("packages", () => {
  it("rejects malformed packages with a clear error", async () => {
    const { pkg } = await setup();
    const cases = ["not json", "{}", JSON.stringify({ ...pkg, format: "other/1" }), JSON.stringify({ ...pkg, credential: { ...pkg.credential, proof: undefined } }), JSON.stringify({ ...pkg, issuerKey: { jwk: { kty: "EC" }, thumbprint: "x" } }), JSON.stringify({ ...pkg, unexpected: true })];
    for (const c of cases) expect(() => parsePackage(c)).toThrow(MalformedPackageError);
  });

  it("round-trips through text and verifies", async () => {
    const { pkg } = await setup();
    const { pkg: back, rawCredential } = parsePackage(JSON.stringify(pkg));
    expect((await verifyPackage(back, rawCredential, { now: NOW })).state).toBe("VERIFIED");
  });

  it("exports public keys only", async () => {
    const { issuer } = await setup();
    const exp = await exportIssuerPublicKey(issuer.thumbprint);
    expect(exp.jwk).not.toHaveProperty("d");
    expect(await getPrivateKey(issuer.thumbprint)).not.toBeNull();
  });

  it("imports a public key as UNTRUSTED and rejects duplicates", async () => {
    const kp = await generateIssuerKeyPair();
    const rec = await importIssuerKey({ jwk: kp.publicJwk, name: "Other College (fictional)", issuerId: "https://other.example/issuer" }, NOW);
    expect(rec.origin).toBe("imported");
    await expect(importIssuerKey({ jwk: kp.publicJwk, name: "x", issuerId: "https://other.example/issuer" }, NOW)).rejects.toThrow(/already/);
    await expect(issueCredential({ issuerThumbprint: rec.thumbprint, template: "course-completion", subjectName: "A", values: { title: "x", awardedOn: "2026-01-01" }, now: NOW })).rejects.toThrow(/private key/);
  });
});

describe("persistence, wallet and deletion", () => {
  it("persists issuers, credentials and references; resolves QR references locally", async () => {
    const { stored } = await setup();
    expect((await getCredential(stored.id))?.credential.proof.proofValue).toBe(stored.credential.proof.proofValue);
    expect((await findByReference(stored.reference))?.id).toBe(stored.id);
    expect(await findByReference("AAAAAAAAAAAAAAAAAAAAAA")).toBeNull();
    expect((await listIssuers()).items).toHaveLength(1);
  });

  it("wallet stores packages and rejects duplicates and malformed imports", async () => {
    const { pkg } = await setup();
    await addPackageToWallet(pkg, NOW);
    await expect(addPackageToWallet(pkg, NOW)).rejects.toBeInstanceOf(DuplicateCredentialError);
    await expect(importPackageText("{ broken", NOW)).rejects.toBeInstanceOf(MalformedPackageError);
  });

  it("reports corrupted records instead of trusting them", async () => {
    const { stored } = await setup();
    await __unsafeRawPut("credentials", "urn:uuid:bad", { id: "urn:uuid:bad", credential: { nope: 1 } });
    const all = await listCredentials();
    expect(all.items.map((c) => c.id)).toEqual([stored.id]);
    expect(all.corrupted).toHaveLength(1);
    await __unsafeRawPut("credentials", stored.id, { ...stored, credential: { ...stored.credential, proof: null } });
    await expect(getCredential(stored.id)).rejects.toBeInstanceOf(CorruptedRecordError);
  });

  it("handles missing records gracefully", async () => {
    expect(await getCredential("urn:uuid:00000000-0000-4000-8000-000000000000")).toBeNull();
    await expect(revokeCredential("urn:uuid:00000000-0000-4000-8000-000000000000", "x", NOW)).rejects.toThrow(/not found/);
  });

  it("explicit deletion removes everything", async () => {
    await seedDemoData(NOW);
    const before = await inventory();
    expect(before.credentials).toBeGreaterThan(0);
    expect(before.keys).toBe(4);
    await deleteAllLocalData();
    const after = await inventory();
    expect(Object.values(after).every((n) => n === 0)).toBe(true);
  });
});
