/**
 * SYNTHETIC TEST FIXTURES. Every institution, person and identifier here is
 * fictional. Domains use the reserved `.example` TLD (RFC 2606).
 */
import type { UnsignedCredential } from "@/domain/credential/schema";
import { VC_V2_CONTEXT, VERIDOCS_CONTEXT, VERIDOCS_PROFILE } from "@/domain/credential/schema";

export const FICTIONAL_ISSUERS = [
  { id: "https://northbridge-institute.example/issuer", name: "Northbridge Institute of Technology (fictional)" },
  { id: "https://lakeshore-academy.example/issuer", name: "Lakeshore Academy of Arts (fictional)" },
] as const;

export function syntheticUnsignedCredential(): UnsignedCredential {
  return {
    "@context": [VC_V2_CONTEXT, VERIDOCS_CONTEXT],
    id: "urn:uuid:3f1c2a9e-6b1d-4c7e-9f0a-2b3c4d5e6f70",
    type: ["VerifiableCredential", "VeridocsEducationalCredential"],
    profile: VERIDOCS_PROFILE,
    issuer: { ...FICTIONAL_ISSUERS[0] },
    validFrom: "2026-01-15T00:00:00Z",
    validUntil: "2031-01-15T00:00:00Z",
    credentialSubject: {
      id: "urn:uuid:9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d",
      name: "Avery Quill (synthetic)",
      achievement: {
        kind: "degree",
        title: "Bachelor of Science in Applied Computing",
        level: "Bachelor",
        fieldOfStudy: "Applied Computing",
        awardedOn: "2026-01-10",
        grade: "First Class",
      },
    },
    version: 1,
    synthetic: true,
  };
}
