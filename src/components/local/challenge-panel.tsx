"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icons";
import { ErrorState } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import type { AnyPresentationReport } from "@/domain/privacy/holder";
import { createVerifierChallenge } from "@/services/holder-binding";
import { errMsg } from "./use-local";

export const DEFAULT_VERIFIER_ID = "https://verifier-desk.example/this-browser";

/** Verifier side: identify this verifier and issue one-time challenges. */
export function ChallengePanel({ verifierId, setVerifierId, requireBinding, setRequireBinding }: { verifierId: string; setVerifierId: (v: string) => void; requireBinding: boolean; setRequireBinding: (v: boolean) => void }) {
  const toast = useToast();
  const vid = useId();
  const [made, setMade] = useState<{ text: string; expiresAt: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  return (
    <fieldset className="min-w-0 space-y-3 rounded-lg border border-border bg-surface-raised p-4" data-testid="challenge-panel">
      <legend className="px-1 text-sm font-medium">Holder binding (challenge–response)</legend>
      <label htmlFor={vid} className="block text-sm font-medium">
        This verifier&apos;s identifier
      </label>
      <input id={vid} value={verifierId} onChange={(e) => setVerifierId(e.target.value.trim())} maxLength={200} spellCheck={false} className="h-11 w-full min-w-0 rounded-md border border-border-strong bg-surface px-3 font-mono text-base sm:text-xs" />
      <Button
        variant="secondary"
        onClick={async () => {
          setErr(null);
          try {
            const c = await createVerifierChallenge(verifierId);
            setMade({ text: c.text, expiresAt: c.challenge.expiresAt });
          } catch (e) {
            setErr(errMsg(e));
          }
        }}
      >
        <Icon.Key className="size-4" /> Create a one-time challenge
      </Button>
      {made ? (
        <div className="space-y-2">
          <p className="text-xs text-fg-muted">Give this to the holder. It expires at {new Date(made.expiresAt).toLocaleTimeString()} and can be answered once.</p>
          <pre className="max-h-40 overflow-auto rounded-md border border-border bg-surface p-3 text-xs [overflow-wrap:anywhere] whitespace-pre-wrap" data-testid="challenge-json"><code>{made.text}</code></pre>
          <Button
            size="sm"
            variant="ghost"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(made.text);
                toast("Challenge copied");
              } catch {
                toast("Copy is not available here; select the text instead", "error");
              }
            }}
          >
            <Icon.Copy className="size-4" /> Copy challenge
          </Button>
        </div>
      ) : null}
      <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
        <input type="checkbox" className="size-4 accent-[var(--brand)]" checked={requireBinding} onChange={(e) => setRequireBinding(e.target.checked)} />
        Require a holder-bound presentation (policy — reported separately, never changes the state)
      </label>
      <p className="text-xs text-fg-muted">Used challenges are remembered in this browser only. Another verifier, browser or device cannot detect a replay made to it.</p>
      {err ? <ErrorState title="Could not create a challenge">{err}</ErrorState> : null}
    </fieldset>
  );
}

const BINDING_TEXT: Record<AnyPresentationReport["binding"]["status"], string> = {
  "holder-bound": "Holder-bound: signed by the issuer-bound holder key for this verifier and challenge",
  "not-holder-bound": "Not holder-bound (format /1): anyone holding this file can present it",
  failed: "Holder binding check failed",
};

export function BindingSummary({ report }: { report: AnyPresentationReport }) {
  const b = report.binding;
  const ok = b.status === "holder-bound";
  return (
    <div className="rounded-lg border border-border bg-surface-raised p-4 text-sm" data-testid="binding-summary" data-binding={b.status} data-code={b.code}>
      <p className="flex items-center gap-2 font-medium">
        {ok ? <Icon.Check className="size-4 text-state-verified" /> : <Icon.Alert className={`size-4 ${b.status === "failed" ? "text-state-invalid" : "text-state-unknown"}`} />}
        {BINDING_TEXT[b.status]}
      </p>
      <p className="mt-1 text-fg-muted">
        <span className="digest">{b.code}</span> — {b.detail}
      </p>
      {b.replayDetected ? <p className="mt-1 font-medium text-state-invalid">Replay detected: this challenge was already used in this browser.</p> : null}
      {report.bindingPolicy ? (
        <p className="mt-1 text-fg-muted">Verifier policy “require holder binding”: {report.bindingPolicy.satisfied ? "satisfied" : "not satisfied"} (does not change the state).</p>
      ) : null}
      <p className="mt-2 text-xs text-fg-subtle">Holder binding shows control of a key. It does not prove the presenter&apos;s legal identity.</p>
    </div>
  );
}
