"use client";

import { useEffect, useState } from "react";
import { canonicalize } from "@/lib/crypto/canonical";
import { sha256Hex } from "@/lib/crypto/digest";
import { UnsignedCredentialSchema } from "@/domain/credential/schema";
import { CHECK_LAYERS, type LayerResult, resolveOverallState, type VerificationState } from "@/domain/verification/status";
import type { Scenario } from "@/data/demo/scenarios";

export interface ScenarioRun {
  state: VerificationState | null;
  results: LayerResult[];
  notes: Partial<Record<LayerResult["layer"], string>>;
  sealedDigest: string | null;
  presentedDigest: string | null;
  /** Layers whose outcome was assigned rather than computed. */
  simulatedLayers: LayerResult["layer"][];
  checkedAt: string | null;
}

/** Runs structure + integrity for real, merges the scenario's simulated layers, resolves the state. */
export function useScenarioVerification(scenario: Scenario, runKey = 0): ScenarioRun {
  const [run, setRun] = useState<ScenarioRun>({ state: null, results: [], notes: {}, sealedDigest: null, presentedDigest: null, simulatedLayers: [], checkedAt: null });

  useEffect(() => {
    let live = true;
    void (async () => {
      const [sealedDigest, presentedDigest] = await Promise.all([sha256Hex(canonicalize(scenario.sealed)), sha256Hex(canonicalize(scenario.presented))]);
      const structureOk = UnsignedCredentialSchema.safeParse(scenario.presented).success;
      const integrityOk = sealedDigest === presentedDigest;
      const notes: ScenarioRun["notes"] = {
        structure: structureOk ? "Well-formed veridocs-vc/1 credential (computed live)." : "Schema validation failed (computed live).",
        integrity: integrityOk ? "Canonical SHA-256 matches the sealed fingerprint (computed live)." : "Canonical SHA-256 differs from the sealed fingerprint (computed live).",
      };
      const results: LayerResult[] = CHECK_LAYERS.map((layer) => {
        if (layer === "structure") return { layer, outcome: structureOk ? "pass" : "fail", code: structureOk ? "OK" : "SCHEMA" };
        if (layer === "integrity") return { layer, outcome: integrityOk ? "pass" : "fail", code: integrityOk ? "DIGEST_MATCH" : "DIGEST_MISMATCH" };
        const sim = scenario.simulated[layer];
        notes[layer] = sim?.note;
        return { layer, outcome: sim?.outcome ?? "skipped", code: sim?.code ?? "NOT_IMPLEMENTED" };
      });
      if (!live) return;
      setRun({
        state: resolveOverallState(results),
        results,
        notes,
        sealedDigest,
        presentedDigest,
        simulatedLayers: CHECK_LAYERS.filter((l) => l !== "structure" && l !== "integrity"),
        checkedAt: new Date().toISOString(),
      });
    })();
    return () => {
      live = false;
    };
  }, [scenario, runKey]);

  return run;
}

/** Builds a downloadable JSON demo report. Clearly marked as simulated; not evidence. */
export function buildDemoReport(scenario: Scenario, run: ScenarioRun) {
  return {
    "@type": "VeridocsDemoVerificationReport",
    notice: "SIMULATED DEMO — NOT VERIFICATION EVIDENCE. Signature, trust, status and validity outcomes were assigned for teaching purposes.",
    app: "VERIDOCS (educational prototype)",
    scenario: scenario.id,
    checkedAt: run.checkedAt,
    overallState: run.state,
    credentialId: scenario.presented.id,
    issuer: scenario.issuerName,
    fingerprints: { algorithm: "RFC 8785 + SHA-256", sealed: run.sealedDigest, presented: run.presentedDigest },
    layers: run.results.map((r) => ({ ...r, simulated: run.simulatedLayers.includes(r.layer), note: run.notes[r.layer] ?? null })),
  };
}

export function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
