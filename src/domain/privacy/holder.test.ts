import { describe, expect, it } from "vitest";
import { generateIssuerKeyPair, randomUrnUuid } from "@/lib/crypto/keys";
import { signCredential } from "@/domain/credential/envelope";
import { type UnsignedCredential, VC_V2_CONTEXT, VERIDOCS_CONTEXT, VERIDOCS_PROFILE } from "@/domain/credential/schema";
import { createPresentation, issueCommitment, signStatusAttestation } from "./disclosure";
import {
  BOUND_PRESENTATION_FORMAT,
  type Challenge,
  type ChallengeStore,
  createBoundPresentation,
  createChallenge,
  parseChallengeText,
  signHolderBinding,
  verifyAnyPresentation,
  type BoundVerifyContext,
} from "./holder";

const NOW = new Date("2026-12-02T10:00:00Z");
const ISSUER_ID = "https://northbridge-institute.example/issuers/demo";
const VERIFIER = "https://admissions.example/desk-1";
const PICK = ["institution", "qualification"];

function memoryStore(): ChallengeStore & { put(c: Challenge): void } {
  const m = new Map<string, { challenge: Challenge; consumedAt?: string; presentationId?: string }>();
  return {
    put: (c) => void m.set(c.nonce, { challenge: c }),
    get: async (n) => m.get(n) ?? null,
    consume: async (n, id, at) => {
      const r = m.get(n);
      if (!r || r.consumedAt) return false;
      r.consumedAt = at.toISOString();
      r.presentationId = id;
      return true;
    },
  };
}

async function fixture() {
  const kp = await generateIssuerKeyPair();
  const holderKp = await generateIssuerKeyPair();
  const unsigned: UnsignedCredential = {
    "@context": [VC_V2_CONTEXT, VERIDOCS_CONTEXT],
    id: randomUrnUuid(),
    type: ["VerifiableCredential", "VeridocsEducationalCredential"],
    profile: VERIDOCS_PROFILE,
    template: "university-degree",
    issuer: { id: ISSUER_ID, name: "Northbridge Institute of Technology (fictional)" },
    validFrom: "2026-06-30T00:00:00Z",
    validUntil: "2031-06-30T00:00:00Z",
    credentialSubject: { id: randomUrnUuid(), name: "Avery Quill (synthetic)", achievement: { kind: "degree", title: "BSc Applied Computing", level: "Bachelor", fieldOfStudy: "Applied Computing", grade: "First Class", awardedOn: "2026-06-30" } },
    version: 1,
    synthetic: true,
  };
  const credential = await signCredential(unsigned, kp.privateKey, kp.thumbprint, "2026-06-30T00:00:00Z");
  const holder = await issueCommitment({ credential, privateKey: kp.privateKey, issuerThumbprint: kp.thumbprint, now: new Date("2026-07-01T00:00:00Z") });
  const binding = await signHolderBinding({ commitment: holder.commitment, holderJwk: holderKp.publicJwk, issuerThumbprint: kp.thumbprint, privateKey: kp.privateKey, now: new Date("2026-07-01T00:00:00Z") });
  const issuerKey = { jwk: kp.publicJwk, thumbprint: kp.thumbprint };
  const attestation = await signStatusAttestation({ credentialId: credential.id, issuerId: ISSUER_ID, issuerThumbprint: kp.thumbprint, privateKey: kp.privateKey, now: NOW });
  const store = memoryStore();
  const challenge = (verifierId = VERIFIER, at = NOW) => {
    const c = createChallenge(verifierId, { now: at });
    store.put(c);
    return c;
  };
  const present = (c: Challenge, extra: { holderPrivateKey?: CryptoKey; binding?: typeof binding; now?: Date } = {}) =>
    createBoundPresentation(holder, PICK, { issuerKey, binding: extra.binding ?? binding, holderPrivateKey: extra.holderPrivateKey ?? holderKp.privateKey, challenge: c, attestation, now: extra.now ?? NOW });
  const ctx = (trust: "trusted" | "untrusted" | null = "trusted", extra: Partial<BoundVerifyContext> = {}): BoundVerifyContext => ({
    now: NOW,
    verifierId: VERIFIER,
    challenges: store,
    lookupIssuer: async (tp) => (trust && tp === kp.thumbprint ? { publicJwk: kp.publicJwk, trust } : null),
    ...extra,
  });
  return { kp, holderKp, holder, binding, issuerKey, attestation, store, challenge, present, ctx, credential };
}

describe("holder-bound presentations (veridocs-sd-presentation/2)", () => {
  it("valid holder-bound presentation verifies and consumes the challenge", async () => {
    const f = await fixture();
    const p = await f.present(f.challenge());
    expect(p.format).toBe(BOUND_PRESENTATION_FORMAT);
    const rep = await verifyAnyPresentation(JSON.stringify(p), f.ctx());
    expect(rep.state).toBe("VERIFIED");
    expect(rep.binding).toMatchObject({ status: "holder-bound", code: "HOLDER_BOUND", consumed: true, replayDetected: false });
  });

  it("a reused challenge is detected as a replay", async () => {
    const f = await fixture();
    const text = JSON.stringify(await f.present(f.challenge()));
    expect((await verifyAnyPresentation(text, f.ctx())).state).toBe("VERIFIED");
    const again = await verifyAnyPresentation(text, f.ctx());
    expect(again.state).toBe("INVALID");
    expect(again.binding).toMatchObject({ code: "CHALLENGE_REUSED", replayDetected: true });
  });

  it("an expired challenge is rejected", async () => {
    const f = await fixture();
    const c = f.challenge(VERIFIER, new Date(NOW.getTime() - 60 * 60 * 1000));
    await expect(f.present(c)).rejects.toThrow(/expired/);
    const p = await f.present(c, { now: new Date(NOW.getTime() - 59 * 60 * 1000) });
    const rep = await verifyAnyPresentation(p, f.ctx());
    expect(rep.state).toBe("INVALID");
    expect(["PRESENTATION_EXPIRED", "CHALLENGE_EXPIRED"]).toContain(rep.binding.code);
  });

  it("a presentation made for another verifier is rejected", async () => {
    const f = await fixture();
    const rep = await verifyAnyPresentation(await f.present(f.challenge("https://other-verifier.example/x")), f.ctx());
    expect(rep.state).toBe("INVALID");
    expect(rep.binding.code).toBe("VERIFIER_MISMATCH");
  });

  it("an unknown challenge is rejected", async () => {
    const f = await fixture();
    const c = createChallenge(VERIFIER, { now: NOW }); // never registered
    const rep = await verifyAnyPresentation(await f.present(c), f.ctx());
    expect(rep.binding.code).toBe("CHALLENGE_UNKNOWN");
    expect(rep.state).toBe("INVALID");
  });

  it("an incorrect holder signature is rejected", async () => {
    const f = await fixture();
    const other = await generateIssuerKeyPair();
    const rep = await verifyAnyPresentation(await f.present(f.challenge(), { holderPrivateKey: other.privateKey }), f.ctx());
    expect(rep.state).toBe("INVALID");
    expect(rep.binding.code).toBe("HOLDER_SIGNATURE_INVALID");
  });

  it("modified disclosed attributes are rejected (Merkle and holder signature)", async () => {
    const f = await fixture();
    const p = await f.present(f.challenge());
    const tampered = structuredClone(p);
    tampered.disclosures[0].value = "Southgate University (fictional)";
    const rep = await verifyAnyPresentation(tampered, f.ctx());
    expect(rep.state).toBe("INVALID");
    expect(rep.binding.code).toBe("HOLDER_SIGNATURE_INVALID");
    expect(rep.results.find((r) => r.layer === "integrity")?.outcome).toBe("fail");
  });

  it("a credential/holder key mismatch is rejected", async () => {
    const f = await fixture();
    const otherHolder = await generateIssuerKeyPair();
    // The issuer bound a DIFFERENT holder key; the attacker signs with their own key.
    const foreign = await signHolderBinding({ commitment: f.holder.commitment, holderJwk: otherHolder.publicJwk, issuerThumbprint: f.kp.thumbprint, privateKey: f.kp.privateKey, now: NOW });
    const p = await f.present(f.challenge());
    const swapped = { ...structuredClone(p), holderBinding: foreign };
    const rep = await verifyAnyPresentation(swapped, f.ctx());
    expect(rep.binding.code).toBe("HOLDER_KEY_MISMATCH");
    expect(rep.state).toBe("INVALID");
  });

  it("a binding not signed by the issuer is rejected", async () => {
    const f = await fixture();
    const attacker = await generateIssuerKeyPair();
    const forged = await signHolderBinding({ commitment: { ...f.holder.commitment, proof: { ...f.holder.commitment.proof, verificationMethod: `${ISSUER_ID}#${attacker.thumbprint}` } }, holderJwk: f.holderKp.publicJwk, issuerThumbprint: attacker.thumbprint, privateKey: attacker.privateKey, now: NOW });
    const p = await f.present(f.challenge(), { binding: { ...forged, commitmentId: f.holder.commitment.id, commitmentRoot: f.holder.commitment.root } });
    const rep = await verifyAnyPresentation(p, f.ctx());
    expect(rep.binding.code).toBe("BINDING_SIGNATURE_INVALID");
    expect(rep.state).toBe("INVALID");
  });

  it("an invalid issuer signature on the commitment is INVALID regardless of the holder proof", async () => {
    const f = await fixture();
    const p = structuredClone(await f.present(f.challenge()));
    p.commitment.proof.proofValue = p.commitment.proof.proofValue.replace(/^./, (ch) => (ch === "A" ? "B" : "A"));
    const rep = await verifyAnyPresentation(p, f.ctx());
    expect(rep.state).toBe("INVALID");
  });

  it("an untrusted issuer stays UNTRUSTED_ISSUER even with a valid holder proof", async () => {
    const f = await fixture();
    const rep = await verifyAnyPresentation(await f.present(f.challenge()), f.ctx("untrusted"));
    expect(rep.state).toBe("UNTRUSTED_ISSUER");
    expect(rep.binding.status).toBe("holder-bound");
  });

  it("legacy /1 presentations still verify and are reported as not holder-bound; requiring binding is policy only", async () => {
    const f = await fixture();
    const legacy = await createPresentation(f.holder, PICK, { issuerKey: f.issuerKey, attestation: f.attestation, now: NOW });
    const rep = await verifyAnyPresentation(JSON.stringify(legacy), f.ctx("trusted", { requireHolderBinding: true }));
    expect(rep.state).toBe("VERIFIED");
    expect(rep.binding.status).toBe("not-holder-bound");
    expect(rep.bindingPolicy).toEqual({ required: true, satisfied: false });
  });

  it("challenges parse strictly and nonces are 16 random bytes", () => {
    const a = createChallenge(VERIFIER, { now: NOW });
    const b = createChallenge(VERIFIER, { now: NOW });
    expect(a.nonce).not.toBe(b.nonce);
    expect(a.nonce).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(parseChallengeText(JSON.stringify(a))).toEqual(a);
    expect(() => parseChallengeText(JSON.stringify({ ...a, extra: 1 }))).toThrow();
    expect(() => createChallenge("has space")).toThrow();
  });
});
