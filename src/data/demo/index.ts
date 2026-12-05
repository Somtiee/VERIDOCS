/**
 * DEMO SEED DATA — entirely synthetic. All institutions, organisations and
 * people are fictional; domains use the reserved `.example` TLD (RFC 2606).
 *
 * The `demoState` values are ASSIGNED for interface preview purposes, not
 * computed by the verification engine (which lands in Phase 03/05). The UI
 * must label them as simulated wherever they are shown.
 */
import type { Expr } from "@/domain/policy/expression";
import type { VerificationState } from "@/domain/verification/status";

export type IssuerTrust = "trusted" | "untrusted" | "suspended" | "unknown";

export interface DemoIssuer {
  id: string;
  slug: string;
  name: string;
  shortName: string;
  country: string;
  trust: IssuerTrust;
  keyLabel: string;
  addedOn: string;
  credentialsIssued: number;
}

export interface DemoCredential {
  id: string;
  slug: string;
  title: string;
  kind: "degree" | "diploma" | "certificate" | "transcript" | "course-completion" | "micro-credential";
  level?: string;
  fieldOfStudy: string;
  grade?: string;
  holder: string;
  holderId: string;
  issuerSlug: string;
  issuedOn: string;
  validUntil?: string;
  version: number;
  previousSlug?: string;
  demoState: VerificationState;
  inWallet: boolean;
}

export interface DemoPolicy {
  id: string;
  name: string;
  description: string;
  owner: string;
  updatedOn: string;
  /** Boolean expression tree used by the builder preview and circuit illustration. */
  expression: PolicyExpr;
}

export type PolicyExpr = Expr<PredicateKey>;

export type PredicateKey =
  | "issuerTrusted"
  | "notExpired"
  | "notRevoked"
  | "isDegree"
  | "levelBachelorPlus"
  | "fieldComputing"
  | "awardedWithin5y";

export const PREDICATE_LABELS: Record<PredicateKey, string> = {
  issuerTrusted: "Issuer trusted",
  notExpired: "Not expired",
  notRevoked: "Not revoked",
  isDegree: "Credential is a degree",
  levelBachelorPlus: "Level ≥ Bachelor",
  fieldComputing: "Field: computing",
  awardedWithin5y: "Awarded within 5 years",
};

export interface DemoActivity {
  id: string;
  at: string;
  actor: string;
  action: "issued" | "verified" | "revoked" | "reissued" | "shared" | "imported-issuer" | "policy-updated";
  subject: string;
  state?: VerificationState;
}

export const DEMO_ORG = { name: "Northbridge Institute of Technology", note: "fictional" } as const;

export const demoIssuers: DemoIssuer[] = [
  { id: "https://northbridge-institute.example/issuer", slug: "northbridge", name: "Northbridge Institute of Technology", shortName: "Northbridge", country: "Fictional — North Region", trust: "trusted", keyLabel: "P-256 · key 1", addedOn: "2026-01-04", credentialsIssued: 6 },
  { id: "https://lakeshore-academy.example/issuer", slug: "lakeshore", name: "Lakeshore Academy of Arts", shortName: "Lakeshore", country: "Fictional — Coastal Region", trust: "trusted", keyLabel: "P-256 · key 1", addedOn: "2026-02-11", credentialsIssued: 3 },
  { id: "https://meridian-polytechnic.example/issuer", slug: "meridian", name: "Meridian Polytechnic", shortName: "Meridian", country: "Fictional — Central Region", trust: "suspended", keyLabel: "P-256 · key 2 (rotated)", addedOn: "2026-03-20", credentialsIssued: 2 },
  { id: "https://harbor-online.example/issuer", slug: "harbor", name: "Harbor Online Learning Collective", shortName: "Harbor", country: "Fictional — Online", trust: "untrusted", keyLabel: "P-256 · key 1", addedOn: "2026-05-02", credentialsIssued: 1 },
  { id: "https://unlisted-college.example/issuer", slug: "unlisted", name: "Unlisted College of Studies", shortName: "Unlisted", country: "Not in directory", trust: "unknown", keyLabel: "Key not in directory", addedOn: "—", credentialsIssued: 1 },
];

export const demoCredentials: DemoCredential[] = [
  { id: "urn:uuid:3f1c2a9e-6b1d-4c7e-9f0a-2b3c4d5e6f70", slug: "nb-bsc-quill", title: "BSc Applied Computing", kind: "degree", level: "Bachelor", fieldOfStudy: "Applied Computing", grade: "First Class", holder: "Avery Quill", holderId: "urn:uuid:9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d", issuerSlug: "northbridge", issuedOn: "2026-01-15", validUntil: "2031-01-15", version: 2, previousSlug: "nb-bsc-quill-v1", demoState: "VERIFIED", inWallet: true },
  { id: "urn:uuid:3f1c2a9e-6b1d-4c7e-9f0a-2b3c4d5e6f71", slug: "nb-bsc-quill-v1", title: "BSc Applied Computing", kind: "degree", level: "Bachelor", fieldOfStudy: "Applied Computing", grade: "Upper Second", holder: "Avery Quill", holderId: "urn:uuid:9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d", issuerSlug: "northbridge", issuedOn: "2026-01-10", validUntil: "2031-01-10", version: 1, demoState: "REVOKED", inWallet: false },
  { id: "urn:uuid:1b2c3d4e-5f60-4a1b-8c2d-3e4f5a6b7c80", slug: "nb-msc-okafor", title: "MSc Data Systems", kind: "degree", level: "Master", fieldOfStudy: "Data Systems", grade: "Distinction", holder: "Ilan Okafor", holderId: "urn:uuid:2c3d4e5f-6a7b-4c8d-9e0f-1a2b3c4d5e6f", issuerSlug: "northbridge", issuedOn: "2025-11-30", validUntil: "2030-11-30", version: 1, demoState: "VERIFIED", inWallet: true },
  { id: "urn:uuid:4d5e6f70-8192-4a3b-9c4d-5e6f70819203", slug: "ls-ba-marlowe", title: "BA Visual Communication", kind: "degree", level: "Bachelor", fieldOfStudy: "Visual Communication", grade: "Merit", holder: "Sasha Marlowe", holderId: "urn:uuid:3d4e5f6a-7b8c-4d9e-8f0a-1b2c3d4e5f6a", issuerSlug: "lakeshore", issuedOn: "2025-07-01", validUntil: "2026-07-01", version: 1, demoState: "EXPIRED", inWallet: true },
  { id: "urn:uuid:5e6f7081-9203-4b4c-8d5e-6f7081920314", slug: "ls-cert-ferreira", title: "Certificate in Typography", kind: "certificate", fieldOfStudy: "Typography", holder: "Rui Ferreira", holderId: "urn:uuid:4e5f6a7b-8c9d-4e0f-9a1b-2c3d4e5f6a7b", issuerSlug: "lakeshore", issuedOn: "2026-04-18", version: 1, demoState: "VERIFIED", inWallet: false },
  { id: "urn:uuid:6f708192-0314-4c5d-9e6f-708192031425", slug: "mp-dip-nakamura", title: "Diploma in Mechatronics", kind: "diploma", level: "Diploma", fieldOfStudy: "Mechatronics", holder: "Hana Nakamura", holderId: "urn:uuid:5f6a7b8c-9d0e-4f1a-8b2c-3d4e5f6a7b8c", issuerSlug: "meridian", issuedOn: "2026-02-27", validUntil: "2031-02-27", version: 1, demoState: "UNTRUSTED_ISSUER", inWallet: true },
  { id: "urn:uuid:70819203-1425-4d6e-8f70-819203142536", slug: "ho-micro-adeyemi", title: "Micro-credential: Secure Web Basics", kind: "micro-credential", fieldOfStudy: "Web Security", holder: "Tobi Adeyemi", holderId: "urn:uuid:6a7b8c9d-0e1f-4a2b-9c3d-4e5f6a7b8c9d", issuerSlug: "harbor", issuedOn: "2026-06-09", version: 1, demoState: "UNTRUSTED_ISSUER", inWallet: false },
  { id: "urn:uuid:81920314-2536-4e7f-9081-920314253647", slug: "uc-cert-lindqvist", title: "Certificate in Archival Studies", kind: "certificate", fieldOfStudy: "Archival Studies", holder: "Elin Lindqvist", holderId: "urn:uuid:7b8c9d0e-1f2a-4b3c-8d4e-5f6a7b8c9d0e", issuerSlug: "unlisted", issuedOn: "2026-03-03", version: 1, demoState: "UNKNOWN", inWallet: false },
  { id: "urn:uuid:92031425-3647-4f80-8192-031425364758", slug: "nb-transcript-quill", title: "Academic Transcript 2022–2026", kind: "transcript", fieldOfStudy: "Applied Computing", holder: "Avery Quill", holderId: "urn:uuid:9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d", issuerSlug: "northbridge", issuedOn: "2026-01-15", version: 1, demoState: "INDETERMINATE", inWallet: true },
  { id: "urn:uuid:a3142536-4758-4091-9203-142536475869", slug: "nb-course-oduya", title: "Course Completion: Applied Cryptography", kind: "course-completion", fieldOfStudy: "Computing", holder: "Kemi Oduya", holderId: "urn:uuid:8c9d0e1f-2a3b-4c4d-9e5f-6a7b8c9d0e1f", issuerSlug: "northbridge", issuedOn: "2026-09-12", version: 1, demoState: "VERIFIED", inWallet: false },
  { id: "urn:uuid:b4253647-5869-41a2-8314-25364758697a", slug: "nb-bsc-tampered", title: "BSc Applied Computing (altered copy)", kind: "degree", level: "Bachelor", fieldOfStudy: "Applied Computing", grade: "First Class", holder: "Jordan Vale", holderId: "urn:uuid:9d0e1f2a-3b4c-4d5e-8f6a-7b8c9d0e1f2a", issuerSlug: "northbridge", issuedOn: "2026-01-15", validUntil: "2031-01-15", version: 1, demoState: "INVALID", inWallet: false },
  { id: "urn:uuid:c5364758-697a-42b3-9425-364758697a8b", slug: "mp-cert-brennan", title: "Certificate in CAD Fundamentals", kind: "certificate", fieldOfStudy: "Engineering Design", holder: "Noor Brennan", holderId: "urn:uuid:0e1f2a3b-4c5d-4e6f-9a7b-8c9d0e1f2a3b", issuerSlug: "meridian", issuedOn: "2025-10-21", validUntil: "2028-10-21", version: 1, demoState: "UNTRUSTED_ISSUER", inWallet: false },
];

export const demoPolicies: DemoPolicy[] = [
  {
    id: "graduate-hiring",
    name: "Graduate hiring — computing roles",
    description: "Trusted, current, unrevoked bachelor-or-higher degree in a computing field.",
    owner: "Fictional HR team",
    updatedOn: "2026-11-02",
    expression: {
      op: "AND",
      args: [
        { op: "PRED", key: "issuerTrusted" },
        { op: "PRED", key: "notExpired" },
        { op: "PRED", key: "notRevoked" },
        { op: "PRED", key: "levelBachelorPlus" },
        { op: "PRED", key: "fieldComputing" },
      ],
    },
  },
  {
    id: "admissions-postgrad",
    name: "Postgraduate admissions",
    description: "Trusted and unrevoked; a degree, or a recent credential in computing.",
    owner: "Fictional admissions office",
    updatedOn: "2026-10-18",
    expression: {
      op: "AND",
      args: [
        { op: "PRED", key: "issuerTrusted" },
        { op: "PRED", key: "notRevoked" },
        { op: "OR", args: [{ op: "PRED", key: "isDegree" }, { op: "AND", args: [{ op: "PRED", key: "awardedWithin5y" }, { op: "PRED", key: "fieldComputing" }] }] },
      ],
    },
  },
  {
    id: "baseline-validity",
    name: "Baseline validity",
    description: "The minimum any credential must satisfy before further review.",
    owner: "Fictional compliance desk",
    updatedOn: "2026-09-30",
    expression: { op: "AND", args: [{ op: "PRED", key: "issuerTrusted" }, { op: "PRED", key: "notExpired" }, { op: "PRED", key: "notRevoked" }] },
  },
];

export const demoActivity: DemoActivity[] = [
  { id: "a1", at: "2026-11-28T14:12:00Z", actor: "Registrar (demo)", action: "issued", subject: "Course Completion: Applied Cryptography — Kemi Oduya" },
  { id: "a2", at: "2026-11-27T09:40:00Z", actor: "Verifier (demo)", action: "verified", subject: "BSc Applied Computing — Avery Quill", state: "VERIFIED" },
  { id: "a3", at: "2026-11-26T16:05:00Z", actor: "Verifier (demo)", action: "verified", subject: "BSc Applied Computing (altered copy) — Jordan Vale", state: "INVALID" },
  { id: "a4", at: "2026-11-25T11:20:00Z", actor: "Registrar (demo)", action: "reissued", subject: "BSc Applied Computing v2 — Avery Quill" },
  { id: "a5", at: "2026-11-25T11:19:00Z", actor: "Registrar (demo)", action: "revoked", subject: "BSc Applied Computing v1 — Avery Quill", state: "REVOKED" },
  { id: "a6", at: "2026-11-21T08:55:00Z", actor: "Holder (demo)", action: "shared", subject: "PrivacyPass: degree + level only — Ilan Okafor" },
  { id: "a7", at: "2026-11-19T13:30:00Z", actor: "Admin (demo)", action: "imported-issuer", subject: "Harbor Online Learning Collective (left untrusted)" },
  { id: "a8", at: "2026-11-02T10:00:00Z", actor: "Admin (demo)", action: "policy-updated", subject: "Graduate hiring — computing roles" },
  { id: "a9", at: "2026-10-30T15:45:00Z", actor: "Verifier (demo)", action: "verified", subject: "BA Visual Communication — Sasha Marlowe", state: "EXPIRED" },
];

export const issuerBySlug = (slug: string) => demoIssuers.find((i) => i.slug === slug);
export const credentialBySlug = (slug: string) => demoCredentials.find((c) => c.slug === slug);
export const policyById = (id: string) => demoPolicies.find((p) => p.id === id);

/** Synthetic daily verification counts for the last 14 days (demo only, not measured). */
export const demoVerificationSeries: { day: string; checks: number }[] = [
  ["18 Nov", 3], ["19 Nov", 5], ["20 Nov", 2], ["21 Nov", 6], ["22 Nov", 1], ["23 Nov", 0], ["24 Nov", 4],
  ["25 Nov", 7], ["26 Nov", 5], ["27 Nov", 8], ["28 Nov", 6], ["29 Nov", 2], ["30 Nov", 1], ["1 Dec", 4],
].map(([day, checks]) => ({ day: day as string, checks: checks as number }));

/** Lifecycle buckets derived from the demo credentials (computed, not hand-entered). */
export function demoLifecycle(today = "2026-12-01") {
  const soon = (d?: string) => !!d && d > today && d <= "2027-03-01";
  return {
    issued: demoCredentials.length,
    active: demoCredentials.filter((c) => c.demoState === "VERIFIED").length,
    expiringSoon: demoCredentials.filter((c) => soon(c.validUntil)).length,
    expired: demoCredentials.filter((c) => c.demoState === "EXPIRED").length,
    revoked: demoCredentials.filter((c) => c.demoState === "REVOKED").length,
    superseded: demoCredentials.filter((c) => demoCredentials.some((x) => x.previousSlug === c.slug)).length,
  };
}
