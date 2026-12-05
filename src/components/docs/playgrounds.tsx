"use client";

import { useEffect, useId, useState } from "react";
import { VerificationStateBadge } from "@/components/verification-state-badge";
import { classifyQrPayload, describeQrPayload } from "@/domain/qr/payload";
import { CHECK_LAYERS, type CheckLayer, type LayerResult, resolveOverallState } from "@/domain/verification/status";
import { FALLBACK_APP_ORIGIN } from "@/lib/app-origin";
import { canonicalize } from "@/lib/crypto/canonical";
import { sha256Hex } from "@/lib/crypto/digest";

const box = "my-5 min-w-0 space-y-3 rounded-lg border border-border bg-surface-raised p-4";
const label = "label-caps";

export function Playground({ kind }: { kind: "jcs" | "qr" | "states" }) {
  return kind === "jcs" ? <JcsPlayground /> : kind === "qr" ? <QrPlayground /> : <StatesPlayground />;
}

function JcsPlayground() {
  const id = useId();
  const [input, setInput] = useState('{ "b": 2, "a": [1.50, "x"], "c": { "z": true, "y": null } }');
  const [out, setOut] = useState<{ canonical: string; digest: string } | { error: string } | null>(null);
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        if (input.length > 20_000) throw new Error("Keep the input under 20,000 characters.");
        const canonical = canonicalize(JSON.parse(input));
        const digest = await sha256Hex(canonical);
        if (live) setOut({ canonical, digest });
      } catch (e) {
        if (live) setOut({ error: e instanceof Error ? e.message : "Invalid JSON" });
      }
    })();
    return () => {
      live = false;
    };
  }, [input]);
  return (
    <div className={box} data-testid="playground-jcs">
      <p className={label}>Playground · RFC 8785</p>
      <label htmlFor={id} className="block text-sm font-medium">
        JSON input
      </label>
      <textarea id={id} rows={4} value={input} spellCheck={false} onChange={(e) => setInput(e.target.value)} className="w-full min-w-0 rounded-md border border-border-strong bg-surface p-3 font-mono text-base sm:text-sm" />
      <div aria-live="polite" className="min-w-0 space-y-2 text-sm">
        {out && "error" in out ? (
          <p className="text-state-invalid">{out.error}</p>
        ) : out ? (
          <>
            <p className="font-medium">Canonical form</p>
            <p className="digest break-all rounded-md bg-surface p-2" data-testid="jcs-output">{out.canonical}</p>
            <p className="font-medium">SHA-256</p>
            <p className="digest break-all rounded-md bg-surface p-2">{out.digest}</p>
          </>
        ) : null}
      </div>
    </div>
  );
}

function QrPlayground() {
  const id = useId();
  const [input, setInput] = useState(`${FALLBACK_APP_ORIGIN}/verify#ref=AbCdEfGhIjKlMnOpQrStUv`);
  const c = classifyQrPayload(input);
  return (
    <div className={box} data-testid="playground-qr">
      <p className={label}>Playground · QR payload check</p>
      <label htmlFor={id} className="block text-sm font-medium">
        Decoded QR text
      </label>
      <input id={id} value={input} spellCheck={false} onChange={(e) => setInput(e.target.value)} className="h-11 w-full min-w-0 rounded-md border border-border-strong bg-surface px-3 font-mono text-base sm:text-sm" />
      <p aria-live="polite" className="text-sm">
        <strong>{c.kind === "reference" ? "Accepted" : "Not accepted"}</strong> — {describeQrPayload(c)}
      </p>
      <p className="text-xs text-fg-muted">Nothing here is opened or fetched: the text is only classified.</p>
    </div>
  );
}

const OUTCOMES: LayerResult["outcome"][] = ["pass", "fail", "unavailable", "skipped"];
const CODES: Partial<Record<CheckLayer, string>> = { trust: "ISSUER_NOT_TRUSTED", validity: "EXPIRED" };

function StatesPlayground() {
  const [outcomes, setOutcomes] = useState<Record<CheckLayer, LayerResult["outcome"]>>(() => Object.fromEntries(CHECK_LAYERS.map((l) => [l, "pass"])) as Record<CheckLayer, LayerResult["outcome"]>);
  const [notInDir, setNotInDir] = useState(false);
  const [expired, setExpired] = useState(true);
  const results: LayerResult[] = CHECK_LAYERS.map((layer) => ({
    layer,
    outcome: outcomes[layer],
    code: layer === "trust" && outcomes.trust === "fail" ? (notInDir ? "ISSUER_NOT_IN_DIRECTORY" : "ISSUER_NOT_TRUSTED") : layer === "validity" && outcomes.validity === "fail" ? (expired ? "EXPIRED" : "NOT_YET_VALID") : (CODES[layer] && outcomes[layer] === "fail" ? CODES[layer] : "OK") ?? "OK",
  }));
  const state = resolveOverallState(results);
  return (
    <div className={box} data-testid="playground-states">
      <p className={label}>Playground · resolveOverallState()</p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {CHECK_LAYERS.map((l) => (
          <label key={l} className="block text-sm font-medium">
            {l}
            <select value={outcomes[l]} onChange={(e) => setOutcomes((o) => ({ ...o, [l]: e.target.value as LayerResult["outcome"] }))} className="mt-1 h-11 w-full rounded-md border border-border-strong bg-surface px-3 text-base sm:text-sm">
              {OUTCOMES.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <div className="flex flex-wrap gap-4 text-sm">
        <label className="flex min-h-11 items-center gap-2">
          <input type="checkbox" className="size-4 accent-[var(--brand)]" checked={notInDir} onChange={(e) => setNotInDir(e.target.checked)} /> Trust failure = key not in directory
        </label>
        <label className="flex min-h-11 items-center gap-2">
          <input type="checkbox" className="size-4 accent-[var(--brand)]" checked={expired} onChange={(e) => setExpired(e.target.checked)} /> Validity failure = expired
        </label>
      </div>
      <p aria-live="polite" className="flex flex-wrap items-center gap-2 text-sm">
        Resolved state: <VerificationStateBadge state={state} />
      </p>
    </div>
  );
}
