/** Synthetic sample credential used by interactive previews. Fictional data only. */
import {
  type UnsignedCredential,
  VC_V2_CONTEXT,
  VERIDOCS_CONTEXT,
  VERIDOCS_PROFILE,
} from "@/domain/credential/schema";

export interface SampleEditable {
  holder: string;
  title: string;
  grade: string;
  awardedOn: string;
}

export const SAMPLE_DEFAULTS: SampleEditable = {
  holder: "Avery Quill (synthetic)",
  title: "Bachelor of Science in Applied Computing",
  grade: "First Class",
  awardedOn: "2026-01-10",
};

export function sampleCredential(e: SampleEditable = SAMPLE_DEFAULTS): UnsignedCredential {
  return {
    "@context": [VC_V2_CONTEXT, VERIDOCS_CONTEXT],
    id: "urn:uuid:3f1c2a9e-6b1d-4c7e-9f0a-2b3c4d5e6f70",
    type: ["VerifiableCredential", "VeridocsEducationalCredential"],
    profile: VERIDOCS_PROFILE,
    issuer: {
      id: "https://northbridge-institute.example/issuer",
      name: "Northbridge Institute of Technology (fictional)",
    },
    validFrom: "2026-01-15T00:00:00Z",
    validUntil: "2031-01-15T00:00:00Z",
    credentialSubject: {
      id: "urn:uuid:9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d",
      name: e.holder,
      achievement: {
        kind: "degree",
        title: e.title,
        level: "Bachelor",
        fieldOfStudy: "Applied Computing",
        awardedOn: e.awardedOn,
        grade: e.grade,
      },
    },
    version: 1,
    synthetic: true,
  };
}
