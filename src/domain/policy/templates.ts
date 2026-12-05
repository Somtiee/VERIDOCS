/**
 * Built-in policy templates (fictional verifier scenarios, synthetic data only).
 */
import type { Condition } from "./conditions";
import { autoLayout } from "./layout";
import { type Policy, POLICY_FORMAT, type PolicyNode } from "./schema";

const cond = (id: string, condition: Condition): PolicyNode => ({ kind: "condition", id, condition });
const gate = (id: string, op: "AND" | "OR" | "NOT", inputs: string[]): PolicyNode => ({ kind: "gate", id, op, inputs });

const SIG = { type: "signature.valid", params: {} } as const;
const TRUST = { type: "issuer.trusted", params: {} } as const;
const NOT_EXPIRED = { type: "credential.notExpired", params: {} } as const;
const NOT_REVOKED = { type: "credential.notRevoked", params: {} } as const;
const FINGERPRINT = { type: "document.fingerprint.valid", params: {} } as const;

function withLayout(p: Omit<Policy, "format" | "layout">): Policy {
  const policy: Policy = { format: POLICY_FORMAT, ...p };
  return { ...policy, layout: autoLayout(policy) };
}

export const POLICY_TEMPLATES: Policy[] = [
  withLayout({
    id: "academic-qualification",
    name: "Academic qualification verification",
    description: "A trusted, current, unrevoked degree, or a diploma at Diploma level, under the veridocs-vc/1 profile. Fictional admissions scenario.",
    nodes: [
      cond("sig", SIG),
      cond("trusted", TRUST),
      cond("current", NOT_EXPIRED),
      cond("unrevoked", NOT_REVOKED),
      cond("degree", { type: "qualification.required", params: { kinds: ["degree"] } }),
      cond("diploma", { type: "qualification.required", params: { kinds: ["diploma"], levels: ["Diploma"] } }),
      cond("profile", { type: "credential.version", params: { profiles: ["veridocs-vc/1"] } }),
      gate("award", "OR", ["degree", "diploma"]),
      gate("all", "AND", ["sig", "trusted", "current", "unrevoked", "award", "profile"]),
    ],
    output: "all",
  }),
  withLayout({
    id: "professional-certification",
    name: "Professional certification verification",
    description: "A professional certification from a trusted issuer that is in date and not revoked. Fictional licensing-desk scenario.",
    nodes: [
      cond("sig", SIG),
      cond("trusted", TRUST),
      cond("current", NOT_EXPIRED),
      cond("unrevoked", NOT_REVOKED),
      cond("cert", { type: "qualification.required", params: { kinds: ["professional-certification"] } }),
      gate("all", "AND", ["sig", "trusted", "current", "unrevoked", "cert"]),
    ],
    output: "all",
  }),
  withLayout({
    id: "employment-credential",
    name: "Employment credential verification",
    description: "A signed employment verification, or a professional certification, from a trusted issuer that has not been revoked. Fictional hiring scenario.",
    nodes: [
      cond("sig", SIG),
      cond("trusted", TRUST),
      cond("unrevoked", NOT_REVOKED),
      cond("employment", { type: "qualification.required", params: { kinds: ["employment-verification"] } }),
      cond("cert", { type: "qualification.required", params: { kinds: ["professional-certification"] } }),
      gate("evidence", "OR", ["employment", "cert"]),
      gate("all", "AND", ["sig", "trusted", "unrevoked", "evidence"]),
    ],
    output: "all",
  }),
  withLayout({
    id: "privacypass-attributes",
    name: "PrivacyPass attribute verification",
    description: "Institution and qualification disclosed with valid proofs from a trusted, current, unrevoked credential, and the synthetic student identifier NOT disclosed (data minimisation).",
    nodes: [
      cond("sig", SIG),
      cond("trusted", TRUST),
      cond("current", NOT_EXPIRED),
      cond("unrevoked", NOT_REVOKED),
      cond("inst", { type: "attribute.disclosed", params: { name: "institution" } }),
      cond("qual", { type: "attribute.disclosed", params: { name: "qualification" } }),
      cond("sid", { type: "attribute.disclosed", params: { name: "holder.studentId" } }),
      gate("minimal", "NOT", ["sid"]),
      gate("all", "AND", ["sig", "trusted", "current", "unrevoked", "inst", "qual", "minimal"]),
    ],
    output: "all",
  }),
  withLayout({
    id: "document-integrity",
    name: "Multi-condition document integrity",
    description: "The PDF matches the signed fingerprint, the signature verifies, the profile is accepted at version 1 or later, and either the issuer is trusted or the credential is unrevoked and current. Fictional records-office scenario.",
    nodes: [
      cond("sig", SIG),
      cond("pdf", FINGERPRINT),
      cond("profile", { type: "credential.version", params: { profiles: ["veridocs-vc/1"], minVersion: 1 } }),
      cond("trusted", TRUST),
      cond("unrevoked", NOT_REVOKED),
      cond("current", NOT_EXPIRED),
      gate("lifecycle", "AND", ["unrevoked", "current"]),
      gate("standing", "OR", ["trusted", "lifecycle"]),
      gate("all", "AND", ["sig", "pdf", "profile", "standing"]),
    ],
    output: "all",
  }),
];

export const templateById = (id: string) => POLICY_TEMPLATES.find((t) => t.id === id);
