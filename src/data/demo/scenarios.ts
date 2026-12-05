/**
 * Synthetic verification scenario packages for the landing page and the
 * verification workspace. Fictional data only.
 *
 * What is REAL: the document fingerprint. Each package carries the credential
 * the issuer "sealed" and the credential being presented; the workspace
 * computes RFC 8785 → SHA-256 of both in the browser and compares them.
 *
 * What is SIMULATED (until Phases 03–05): signature, issuer trust, revocation
 * status and validity outcomes, which are assigned per scenario and must be
 * labelled as simulated wherever shown.
 */
import type { UnsignedCredential } from "@/domain/credential/schema";
import type { CheckLayer, CheckOutcome } from "@/domain/verification/status";
import { SAMPLE_DEFAULTS, sampleCredential } from "./sample-credential";

export type ScenarioId = "valid" | "modified" | "revoked" | "unknown-issuer" | "expired";

export interface Scenario {
  id: ScenarioId;
  title: string;
  short: string;
  summary: string;
  issuerName: string;
  issuerTrust: "Trusted in your directory" | "Not in your directory";
  keyLabel: string;
  statusNote: string;
  /** What the issuer sealed. */
  sealed: UnsignedCredential;
  /** What is being presented (may differ: tampering). */
  presented: UnsignedCredential;
  /** Simulated outcomes for layers other than structure/integrity. */
  simulated: Partial<Record<CheckLayer, { outcome: CheckOutcome; code: string; note: string }>>;
  /** Field paths that differ, for highlighting. */
  changedFields: string[];
}

const base = sampleCredential(SAMPLE_DEFAULTS);
const withIssuer = (c: UnsignedCredential, id: string, name: string): UnsignedCredential => ({ ...c, issuer: { id, name } });

const PASS_SIG = { outcome: "pass", code: "SIGNATURE_VALID", note: "ECDSA P-256 signature matches the issuer key (simulated until Phase 03)." } as const;
const PASS_TRUST = { outcome: "pass", code: "ISSUER_TRUSTED", note: "Key thumbprint is trusted in your directory (simulated until Phase 04)." } as const;
const PASS_STATUS = { outcome: "pass", code: "NOT_REVOKED", note: "Status list entry is clear (simulated until Phase 05)." } as const;
const PASS_VALID = { outcome: "pass", code: "IN_WINDOW", note: "Today is within validFrom … validUntil (simulated until Phase 05)." } as const;

export const SCENARIOS: Scenario[] = [
  {
    id: "valid",
    title: "Valid credential",
    short: "Valid",
    summary: "Unaltered, signed by a trusted issuer, in date and not revoked.",
    issuerName: "Northbridge Institute of Technology (fictional)",
    issuerTrust: "Trusted in your directory",
    keyLabel: "P-256 · thumbprint nb-7Q4…k2",
    statusNote: "Status list nb-2026 · index 41 · clear",
    sealed: base,
    presented: base,
    simulated: { authenticity: PASS_SIG, trust: PASS_TRUST, status: PASS_STATUS, validity: PASS_VALID },
    changedFields: [],
  },
  {
    id: "modified",
    title: "Modified document",
    short: "Modified",
    summary: "Someone changed the grade after issue. The fingerprint no longer matches, so the signature cannot cover it.",
    issuerName: "Northbridge Institute of Technology (fictional)",
    issuerTrust: "Trusted in your directory",
    keyLabel: "P-256 · thumbprint nb-7Q4…k2",
    statusNote: "Not evaluated: the document is invalid",
    sealed: base,
    presented: sampleCredential({ ...SAMPLE_DEFAULTS, grade: "First Class with Distinction" }),
    simulated: {
      authenticity: { outcome: "fail", code: "SIGNATURE_MISMATCH", note: "The signature covers the original bytes, not these (simulated until Phase 03)." },
      trust: { outcome: "skipped", code: "SKIPPED", note: "Not evaluated: the document is invalid." },
      status: { outcome: "skipped", code: "SKIPPED", note: "Not evaluated: the document is invalid." },
      validity: { outcome: "skipped", code: "SKIPPED", note: "Not evaluated: the document is invalid." },
    },
    changedFields: ["credentialSubject.achievement.grade"],
  },
  {
    id: "revoked",
    title: "Revoked credential",
    short: "Revoked",
    summary: "Authentic and unaltered, but the issuer revoked it after correcting an error.",
    issuerName: "Northbridge Institute of Technology (fictional)",
    issuerTrust: "Trusted in your directory",
    keyLabel: "P-256 · thumbprint nb-7Q4…k2",
    statusNote: "Status list nb-2026 · index 12 · REVOKED on 25 Nov 2026",
    sealed: { ...base, id: "urn:uuid:3f1c2a9e-6b1d-4c7e-9f0a-2b3c4d5e6f71" },
    presented: { ...base, id: "urn:uuid:3f1c2a9e-6b1d-4c7e-9f0a-2b3c4d5e6f71" },
    simulated: {
      authenticity: PASS_SIG,
      trust: PASS_TRUST,
      status: { outcome: "fail", code: "REVOKED", note: "Bit 12 is set in the issuer's status list (simulated until Phase 05)." },
      validity: PASS_VALID,
    },
    changedFields: [],
  },
  {
    id: "unknown-issuer",
    title: "Unknown issuer",
    short: "Unknown issuer",
    summary: "The signature is internally consistent, but the key is not in your trusted directory, so it cannot be attributed.",
    issuerName: "Unlisted College of Studies (fictional)",
    issuerTrust: "Not in your directory",
    keyLabel: "P-256 · thumbprint uc-Zr1…9a (unknown)",
    statusNote: "Not evaluated: issuer unknown",
    sealed: withIssuer(base, "https://unlisted-college.example/issuer", "Unlisted College of Studies (fictional)"),
    presented: withIssuer(base, "https://unlisted-college.example/issuer", "Unlisted College of Studies (fictional)"),
    simulated: {
      authenticity: { outcome: "pass", code: "SIGNATURE_VALID", note: "Signature verifies under the embedded key (simulated until Phase 03)." },
      trust: { outcome: "fail", code: "ISSUER_NOT_IN_DIRECTORY", note: "This key thumbprint is not in your directory (simulated until Phase 04)." },
      status: { outcome: "skipped", code: "SKIPPED", note: "Not evaluated: issuer unknown." },
      validity: { outcome: "skipped", code: "SKIPPED", note: "Not evaluated: issuer unknown." },
    },
    changedFields: [],
  },
  {
    id: "expired",
    title: "Expired credential",
    short: "Expired",
    summary: "Authentic and trusted, but past its validUntil date.",
    issuerName: "Lakeshore Academy of Arts (fictional)",
    issuerTrust: "Trusted in your directory",
    keyLabel: "P-256 · thumbprint ls-Pa8…0c",
    statusNote: "Status list ls-2025 · index 3 · clear",
    sealed: { ...withIssuer(base, "https://lakeshore-academy.example/issuer", "Lakeshore Academy of Arts (fictional)"), validFrom: "2025-07-01T00:00:00Z", validUntil: "2026-07-01T00:00:00Z" },
    presented: { ...withIssuer(base, "https://lakeshore-academy.example/issuer", "Lakeshore Academy of Arts (fictional)"), validFrom: "2025-07-01T00:00:00Z", validUntil: "2026-07-01T00:00:00Z" },
    simulated: {
      authenticity: PASS_SIG,
      trust: PASS_TRUST,
      status: PASS_STATUS,
      validity: { outcome: "fail", code: "EXPIRED", note: "validUntil 1 Jul 2026 has passed (simulated until Phase 05)." },
    },
    changedFields: [],
  },
];

export const scenarioById = (id: ScenarioId) => SCENARIOS.find((s) => s.id === id)!;
