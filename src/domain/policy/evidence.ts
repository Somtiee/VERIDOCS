/**
 * Evidence mapping: verification-engine results → circuit inputs (TRUE /
 * FALSE / UNKNOWN), with the evidence each value rests on.
 *
 * Rules (docs/CIRCUIT_SPEC.md §7):
 *  - Cryptographic and lifecycle conditions copy the engine's layer outcome:
 *    pass → TRUE, fail → FALSE, unavailable / skipped → UNKNOWN.
 *  - "Document fingerprint" is TRUE only when a PDF was actually compared.
 *  - Claims-based conditions (qualification, version, attributes) are UNKNOWN
 *    unless the issuer signature verified; for PrivacyPass an attribute counts
 *    only with a valid inclusion proof.
 *  - Nothing unavailable is ever mapped to TRUE.
 * The circuit never re-verifies anything; it consumes these values.
 */
import { z } from "zod";
import { CHECK_LAYERS, CHECK_OUTCOMES, type CheckLayer, type CheckOutcome, type LayerResult, type VerificationState, VerificationStateSchema } from "@/domain/verification/status";
import { attributeLabel } from "@/domain/privacy/disclosure";
import { type Condition, describeCondition, kindLabel, type AchievementKind } from "./conditions";
import type { Tri } from "./logic";
import type { PolicyVariable } from "./normalize";

export interface EvidenceAttribute {
  name: string;
  value: string;
  /** Proven by the issuer signature (full credential) or a valid inclusion proof (PrivacyPass). */
  proven: boolean;
}

export interface EvidenceInput {
  source: "credential" | "presentation";
  state: VerificationState;
  results: readonly LayerResult[];
  notes: Partial<Record<CheckLayer, string>>;
  /** Attributes known to the verifier. For a presentation, only the disclosed ones. */
  attributes: EvidenceAttribute[];
  profile?: string;
  version?: number;
  checkedAt: string;
}

/** Validates evidence handed between screens (sessionStorage) before use. */
export const EvidenceInputSchema = z.strictObject({
  source: z.enum(["credential", "presentation"]),
  state: VerificationStateSchema,
  results: z.array(z.strictObject({ layer: z.enum(CHECK_LAYERS), outcome: z.enum(CHECK_OUTCOMES), code: z.string().max(80) })).max(CHECK_LAYERS.length),
  notes: z.partialRecord(z.enum(CHECK_LAYERS), z.string().max(1000)),
  attributes: z.array(z.strictObject({ name: z.string().max(80), value: z.string().max(400), proven: z.boolean() })).max(64),
  profile: z.string().max(40).optional(),
  version: z.number().int().min(1).max(100_000).optional(),
  checkedAt: z.iso.datetime({ offset: true }),
});

export interface ConditionEvidence {
  variable: number;
  condition: Condition;
  description: string;
  value: Tri;
  /** Plain-English reason for the value. */
  basis: string;
  origin: "verification-engine" | "claims" | "manual";
  layer?: CheckLayer;
  outcome?: CheckOutcome;
  code?: string;
}

const LAYER_FOR: Partial<Record<Condition["type"], CheckLayer>> = {
  "signature.valid": "authenticity",
  "issuer.trusted": "trust",
  "document.fingerprint.valid": "integrity",
  "credential.notExpired": "validity",
  "credential.notRevoked": "status",
};

const fromOutcome = (o: CheckOutcome | undefined): Tri => (o === "pass" ? "T" : o === "fail" ? "F" : "U");

export function mapEvidence(vars: readonly PolicyVariable[], input: EvidenceInput): ConditionEvidence[] {
  const layer = (l: CheckLayer) => input.results.find((r) => r.layer === l);
  const authenticated = layer("authenticity")?.outcome === "pass";
  const attr = (name: string) => input.attributes.find((a) => a.name === name);

  return vars.map((v): ConditionEvidence => {
    const c = v.condition;
    const base = { variable: v.index, condition: c, description: describeCondition(c) };
    const l = LAYER_FOR[c.type];
    if (l) {
      const r = layer(l);
      let value = fromOutcome(r?.outcome);
      let basis = input.notes[l] ?? (r ? `${l} check: ${r.outcome}` : `No ${l} result was produced.`);
      if (c.type === "document.fingerprint.valid" && r?.outcome === "pass" && r.code !== "DOCUMENT_MATCH") {
        value = "U";
        basis =
          input.source === "presentation"
            ? "PrivacyPass presentations do not carry the document, so no fingerprint was compared."
            : r.code === "DOCUMENT_NOT_SUPPLIED"
              ? "No PDF was supplied, so the fingerprint was not compared. Not treated as a pass."
              : "This credential has no attached document to compare.";
      }
      if (c.type === "document.fingerprint.valid" && input.source === "presentation") {
        value = "U";
        basis = "PrivacyPass presentations do not carry the document, so no fingerprint was compared.";
      }
      return { ...base, value, basis, origin: "verification-engine", layer: l, outcome: r?.outcome, code: r?.code };
    }

    if (!authenticated) {
      return { ...base, value: "U", basis: "The issuer signature did not verify, so the signed claims cannot be relied on.", origin: "claims" };
    }

    switch (c.type) {
      case "qualification.required": {
        const kind = attr("qualification.kind");
        if (!kind?.proven) return { ...base, value: "U", basis: input.source === "presentation" ? "The credential kind was not disclosed with a valid proof." : "The credential kind is missing.", origin: "claims" };
        if (!c.params.kinds.includes(kind.value as AchievementKind)) {
          return { ...base, value: "F", basis: `The credential is a ${kindLabel(kind.value as AchievementKind) ?? kind.value}, not a ${c.params.kinds.map(kindLabel).join(" / ")}.`, origin: "claims" };
        }
        const notes = [`Kind: ${kindLabel(kind.value as AchievementKind)}.`];
        if (c.params.levels) {
          const level = attr("qualification.level");
          if (!level?.proven) return { ...base, value: input.source === "presentation" ? "U" : "F", basis: input.source === "presentation" ? "The level was not disclosed." : "The credential has no level.", origin: "claims" };
          if (!c.params.levels.some((x) => x.toLowerCase() === level.value.toLowerCase())) return { ...base, value: "F", basis: `Level “${level.value}” is not accepted.`, origin: "claims" };
          notes.push(`Level: ${level.value}.`);
        }
        if (c.params.fieldContains) {
          const field = attr("qualification.field");
          if (!field?.proven) return { ...base, value: input.source === "presentation" ? "U" : "F", basis: input.source === "presentation" ? "The field of study was not disclosed." : "The credential has no field of study.", origin: "claims" };
          if (!field.value.toLowerCase().includes(c.params.fieldContains.toLowerCase())) return { ...base, value: "F", basis: `Field “${field.value}” does not contain “${c.params.fieldContains}”.`, origin: "claims" };
          notes.push(`Field: ${field.value}.`);
        }
        return { ...base, value: "T", basis: `Signed claims match. ${notes.join(" ")}`, origin: "claims" };
      }
      case "attribute.disclosed": {
        const a = attr(c.params.name);
        const label = attributeLabel(c.params.name);
        if (!a) return { ...base, value: "F", basis: input.source === "presentation" ? `“${label}” was not disclosed.` : `The credential has no “${label}” attribute.`, origin: "claims" };
        if (!a.proven) return { ...base, value: "F", basis: `“${label}” was disclosed but its inclusion proof is invalid.`, origin: "claims" };
        return { ...base, value: "T", basis: input.source === "presentation" ? `“${label}” is disclosed with a valid inclusion proof.` : `“${label}” is part of the signed credential.`, origin: "claims" };
      }
      case "credential.version": {
        if (!input.profile) return { ...base, value: "U", basis: "The profile is not known.", origin: "claims" };
        if (!(c.params.profiles as readonly string[]).includes(input.profile)) return { ...base, value: "F", basis: `Profile “${input.profile}” is not accepted.`, origin: "claims" };
        if (c.params.minVersion !== undefined) {
          if (input.version === undefined) return { ...base, value: "U", basis: "The credential version number is not disclosed.", origin: "claims" };
          if (input.version < c.params.minVersion) return { ...base, value: "F", basis: `Version ${input.version} is below the minimum ${c.params.minVersion}.`, origin: "claims" };
        }
        return { ...base, value: "T", basis: `Profile ${input.profile}${input.version !== undefined ? `, version ${input.version}` : ""}.`, origin: "claims" };
      }
      default:
        return { ...base, value: "U", basis: "No mapping for this condition.", origin: "claims" };
    }
  });
}

/** Manual (what-if) inputs for the editor and explorer: clearly labelled, never engine evidence. */
export function manualEvidence(vars: readonly PolicyVariable[], values: readonly Tri[]): ConditionEvidence[] {
  return vars.map((v) => ({
    variable: v.index,
    condition: v.condition,
    description: describeCondition(v.condition),
    value: values[v.index] ?? "U",
    basis: "Set by hand for simulation. Not a verification result.",
    origin: "manual",
  }));
}
