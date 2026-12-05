/**
 * PolicyEngine service: bundled templates + user-saved policies (IndexedDB),
 * evidence adapters for both verifiers, and evaluation with activity logging.
 * Policy outcomes are reported separately and never alter a verification state.
 */
import type { PresentationReport } from "@/domain/privacy/disclosure";
import { attributesFromCredential } from "@/domain/privacy/disclosure";
import { compilePolicy, type CompiledPolicy, evaluateCompiled, policyFingerprint, type PolicyEvaluation } from "@/domain/policy/engine";
import { type EvidenceInput, mapEvidence } from "@/domain/policy/evidence";
import { OUTCOME_LABEL } from "@/domain/policy/logic";
import { parsePolicyObject, type PolicyIssue } from "@/domain/policy/parser";
import { type Policy, PolicySchema } from "@/domain/policy/schema";
import { POLICY_TEMPLATES, templateById } from "@/domain/policy/templates";
import { deletePolicy, getPolicy, listPolicies, putPolicy, type StoredPolicy } from "@/repositories/db";
import { recordEvent } from "./activity";
import type { VerificationReport } from "./verify";

export { POLICY_TEMPLATES };

export interface PolicyChoice {
  id: string;
  name: string;
  description: string;
  source: "template" | "saved";
  policy: Policy;
  updatedAt?: string;
}

export const templateChoices = (): PolicyChoice[] => POLICY_TEMPLATES.map((p) => ({ id: p.id, name: p.name, description: p.description, source: "template", policy: p }));

export async function listPolicyChoices(opts: { orgId?: string | null } = {}): Promise<{ items: PolicyChoice[]; corrupted: number }> {
  let saved: StoredPolicy[] = [];
  let corrupted = 0;
  try {
    const r = await listPolicies();
    // Policies saved before v5 have no organisation and are shared by all.
    saved = r.items.filter((p) => !opts.orgId || !p.organizationId || p.organizationId === opts.orgId);
    corrupted = r.corrupted.length;
  } catch {
    /* storage unavailable: templates still work */
  }
  return {
    items: [...templateChoices(), ...saved.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map((s): PolicyChoice => ({ id: s.policy.id, name: s.policy.name, description: s.policy.description, source: "saved", policy: s.policy, updatedAt: s.updatedAt }))],
    corrupted,
  };
}

export async function loadPolicy(id: string): Promise<PolicyChoice | null> {
  const t = templateById(id);
  if (t) return { id, name: t.name, description: t.description, source: "template", policy: t };
  const s = await getPolicy(id);
  return s ? { id, name: s.policy.name, description: s.policy.description, source: "saved", policy: s.policy, updatedAt: s.updatedAt } : null;
}

const slug = (name: string) =>
  name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "policy";

/** A fresh id that collides with neither a template nor a saved policy. */
export async function uniquePolicyId(name: string): Promise<string> {
  const base = `my-${slug(name)}`;
  let id = base;
  for (let i = 2; templateById(id) || (await getPolicy(id).catch(() => null)); i++) id = `${base}-${i}`;
  return id;
}

/** True when the id belongs to a template or a policy already saved in this browser. */
export async function policyIdTaken(id: string): Promise<boolean> {
  return Boolean(templateById(id) || (await getPolicy(id).catch(() => null)));
}

export class TemplateReadOnlyError extends Error {
  constructor() {
    super("Templates are read-only. Save a copy under a new name.");
    this.name = "TemplateReadOnlyError";
  }
}

/** Saves a schema-valid policy (semantic issues are allowed in a draft and reported back). */
export async function savePolicy(policy: Policy, opts: { fromTemplate?: string; now?: Date; organizationId?: string | null } = {}): Promise<{ saved: StoredPolicy; issues: PolicyIssue[] }> {
  const p = PolicySchema.parse(policy);
  if (templateById(p.id)) throw new TemplateReadOnlyError();
  const now = (opts.now ?? new Date()).toISOString();
  const existing = await getPolicy(p.id).catch(() => null);
  const saved: StoredPolicy = { policy: p, createdAt: existing?.createdAt ?? now, updatedAt: now, ...(opts.fromTemplate ?? existing?.fromTemplate ? { fromTemplate: opts.fromTemplate ?? existing?.fromTemplate } : {}), ...((existing?.organizationId ?? opts.organizationId) ? { organizationId: (existing?.organizationId ?? opts.organizationId) as string } : {}) };
  await putPolicy(saved);
  const issues = parsePolicyObject(p).issues;
  await recordEvent({ kind: "policy-saved", summary: `Saved policy “${p.name}”${issues.length ? ` (${issues.length} issue${issues.length === 1 ? "" : "s"} to fix)` : ""}`, refs: { policyId: p.id, ...(saved.organizationId ? { organizationId: saved.organizationId } : {}) }, at: opts.now });
  return { saved, issues };
}

export async function removePolicy(id: string): Promise<void> {
  const s = await getPolicy(id);
  if (!s) return;
  await deletePolicy(id);
  await recordEvent({ kind: "policy-deleted", summary: `Deleted policy “${s.policy.name}”`, refs: { policyId: id } });
}

// ------------------------------------------------------------- evidence

export function evidenceFromVerification(r: VerificationReport): EvidenceInput {
  const authenticated = r.results.find((x) => x.layer === "authenticity")?.outcome === "pass";
  return {
    source: "credential",
    state: r.state,
    results: r.results,
    notes: r.notes,
    attributes: r.credential ? attributesFromCredential(r.credential).map((a) => ({ ...a, proven: authenticated })) : [],
    profile: r.credential?.profile,
    version: r.credential?.version,
    checkedAt: r.checkedAt,
  };
}

export function evidenceFromPresentation(r: PresentationReport): EvidenceInput {
  const authenticated = r.results.find((x) => x.layer === "authenticity")?.outcome === "pass";
  return {
    source: "presentation",
    state: r.state,
    results: r.results,
    notes: r.notes,
    attributes: r.disclosed.map((d) => ({ name: d.name, value: d.value, proven: authenticated && d.inclusion.ok })),
    profile: r.presentation?.commitment.sdVersion,
    checkedAt: r.checkedAt,
  };
}

export interface PolicyCheck {
  compiled: CompiledPolicy;
  evaluation: PolicyEvaluation;
  policySha256: string;
  subject: { label: string; state: VerificationReport["state"]; source: EvidenceInput["source"]; credentialId?: string; checkedAt: string };
}

export async function checkPolicy(policy: Policy, evidence: EvidenceInput, opts: { label: string; credentialId?: string; record?: boolean }): Promise<PolicyCheck> {
  const compiled = compilePolicy(policy);
  if (!compiled.ok) throw new Error(compiled.issues[0]?.message ?? "Policy has errors.");
  const evaluation = evaluateCompiled(compiled, mapEvidence(compiled.variables, evidence));
  if (opts.record !== false) {
    await recordEvent({
      kind: "policy-evaluated",
      summary: `${OUTCOME_LABEL[evaluation.outcome]}: “${policy.name}” for ${opts.label} (verification state unchanged)`,
      outcome: evidence.state,
      refs: { policyId: policy.id, ...(opts.credentialId ? { credentialId: opts.credentialId } : {}) },
    });
  }
  return { compiled, evaluation, policySha256: await policyFingerprint(policy), subject: { label: opts.label, state: evidence.state, source: evidence.source, credentialId: opts.credentialId, checkedAt: evidence.checkedAt } };
}

export const policyFilename = (p: Policy) => `${p.id}.veridocs-policy.json`;
export const circuitFilename = (p: Policy) => `${p.id}.veridocs-circuit.json`;
