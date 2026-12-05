"use client";

import { useId, useState } from "react";
import { SignedCredentialSchema, UnsignedCredentialSchema } from "@/domain/credential/schema";
import { type LayerResult, resolveOverallState } from "@/domain/verification/status";
import { sampleCredential } from "@/data/demo/sample-credential";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/states";
import { LiveBadge } from "@/components/ui/preview";
import { VerificationStateBadge } from "@/components/verification-state-badge";
import { LayerList } from "@/components/verification/layer-list";

const MAX_CHARS = 200_000;

export interface StructureCheck {
  ok: boolean;
  signed: boolean;
  issues: string[];
  results: LayerResult[];
}

/** Structure check is real (Zod). Other layers are reported as not checked until their phase. */
export function checkStructure(text: string): StructureCheck {
  const pending = (["integrity", "authenticity", "trust", "status", "validity"] as const).map(
    (layer) => ({ layer, outcome: "skipped", code: "NOT_IMPLEMENTED" }) as LayerResult,
  );
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, signed: false, issues: ["Not valid JSON."], results: [{ layer: "structure", outcome: "fail", code: "JSON_PARSE" }, ...pending] };
  }
  const signed = typeof data === "object" && data !== null && "proof" in data;
  const parsed = (signed ? SignedCredentialSchema : UnsignedCredentialSchema).safeParse(data);
  const issues = parsed.success ? [] : parsed.error.issues.slice(0, 6).map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`);
  return {
    ok: parsed.success,
    signed,
    issues,
    results: [{ layer: "structure", outcome: parsed.success ? "pass" : "fail", code: parsed.success ? "OK" : "SCHEMA" }, ...pending],
  };
}

export function JsonVerifier() {
  const id = useId();
  const [text, setText] = useState("");
  const [result, setResult] = useState<StructureCheck | null>(null);
  const [error, setError] = useState<string | null>(null);

  function run() {
    setError(null);
    if (!text.trim()) {
      setResult(null);
      setError("Paste a credential JSON document first.");
      return;
    }
    if (text.length > MAX_CHARS) {
      setResult(null);
      setError(`Input is ${text.length.toLocaleString()} characters; the limit is ${MAX_CHARS.toLocaleString()}.`);
      return;
    }
    setResult(checkStructure(text));
  }

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
      <div className="space-y-3 rounded-lg border border-border bg-surface p-5 sm:p-6">
        <label htmlFor={id} className="text-sm font-medium">
          Credential JSON
        </label>
        <textarea
          id={id}
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={14}
          spellCheck={false}
          placeholder='{"@context": ["https://www.w3.org/ns/credentials/v2", …]}'
          className="w-full rounded-lg border border-border-strong bg-bg p-3 font-mono text-xs leading-relaxed"
        />
        <div className="flex flex-wrap gap-2">
          <Button onClick={run}>Check credential</Button>
          <Button variant="secondary" onClick={() => setText(JSON.stringify(sampleCredential(), null, 2))}>
            Load valid sample
          </Button>
          <Button variant="ghost" onClick={() => setText(JSON.stringify({ ...sampleCredential(), synthetic: false }, null, 2))}>
            Load malformed sample
          </Button>
        </div>
      </div>
      <div className="space-y-4" aria-live="polite">
        {error ? <ErrorState title="Cannot check">{error}</ErrorState> : null}
        {result ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <VerificationStateBadge state={resolveOverallState(result.results)} size="lg" />
              <div className="flex flex-wrap gap-1.5">
                <LiveBadge />
                <span className="rounded-full border border-border px-2 py-0.5 text-xs text-fg-muted">Structure check only</span>
              </div>
            </div>
            {result.issues.length ? (
              <ul className="rounded-xl border border-state-invalid/40 bg-surface p-4 font-mono text-xs text-state-invalid">
                {result.issues.map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
            ) : null}
            <LayerList
              results={result.results}
              notes={{
                integrity: "Not checked by this tool — verify a signed package for integrity.",
                authenticity: "Not checked by this tool — signatures are checked in the “Signed package” tab.",
                trust: "Not checked by this tool — trust is checked against your directory in the “Signed package” tab.",
                status: "Not checked by this tool — revocation records and status lists are checked in the “Signed package” tab.",
                validity: "Not checked by this tool — the validity window is checked in the “Signed package” tab.",
              }}
            />
          </>
        ) : !error ? (
          <div className="flex min-h-64 flex-col items-center justify-center rounded-lg border border-dashed border-border-strong p-8 text-center text-sm text-fg-muted">
            <p className="font-medium text-fg">Nothing checked yet</p>
            <p className="mt-1 max-w-xs">Paste a credential, or load a sample, then choose “Check credential”.</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
