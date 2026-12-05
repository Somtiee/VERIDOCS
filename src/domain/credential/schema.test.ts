import { describe, expect, it } from "vitest";
import { syntheticUnsignedCredential } from "../../../tests/fixtures/credentials";
import { SignedCredentialSchema, UnsignedCredentialSchema } from "./schema";

describe("credential schema", () => {
  it("accepts the synthetic fixture", () => {
    expect(UnsignedCredentialSchema.safeParse(syntheticUnsignedCredential()).success).toBe(true);
  });
  it("requires the VC 2.0 context first", () => {
    const c = syntheticUnsignedCredential();
    const bad = { ...c, "@context": [c["@context"][1], c["@context"][0]] };
    expect(UnsignedCredentialSchema.safeParse(bad).success).toBe(false);
  });
  it("requires synthetic: true", () => {
    expect(UnsignedCredentialSchema.safeParse({ ...syntheticUnsignedCredential(), synthetic: false }).success).toBe(
      false,
    );
  });
  it("rejects a non-urn:uuid subject id (no government identifiers)", () => {
    const c = syntheticUnsignedCredential();
    const bad = { ...c, credentialSubject: { ...c.credentialSubject, id: "SSN-123-45-6789" } };
    expect(UnsignedCredentialSchema.safeParse(bad).success).toBe(false);
  });
  it("rejects a signed credential with a malformed proofValue", () => {
    const signed = {
      ...syntheticUnsignedCredential(),
      proof: {
        type: "VeridocsEcdsaP256JcsSignature",
        created: "2026-01-15T10:00:00Z",
        verificationMethod: "https://issuers.example/northbridge#abc",
        proofPurpose: "assertionMethod",
        proofValue: "too-short",
      },
    };
    expect(SignedCredentialSchema.safeParse(signed).success).toBe(false);
  });
});
