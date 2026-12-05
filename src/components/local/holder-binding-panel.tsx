"use client";

import { useId, useState } from "react";
import { readActiveOrg } from "@/client/active-org";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icons";
import { ErrorState, LoadingState } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { bindHolderKey, bindingFor, createBoundPresentationFor, createHolderKey } from "@/services/holder-binding";
import { errMsg, useLocal } from "./use-local";

/**
 * Holder side of holder binding: bind the credential to a holder key (signed
 * by the issuer), then answer a verifier's challenge with a holder-bound
 * presentation (veridocs-sd-presentation/2).
 */
export function HolderBindingPanel({ credentialId, names, onMade }: { credentialId: string; names: string[]; onMade: (r: { text: string; filename: string; count: number }) => void }) {
  const toast = useToast();
  const challengeId = useId();
  const binding = useLocal(() => bindingFor(credentialId), [credentialId]);
  const [challenge, setChallenge] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function bind() {
    setBusy(true);
    setErr(null);
    try {
      const key = await createHolderKey("PrivacyPass holder key", { organizationId: readActiveOrg() });
      await bindHolderKey(credentialId, key.thumbprint);
      binding.refresh();
      toast("Holder key created and bound by the issuer");
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  async function present() {
    setBusy(true);
    setErr(null);
    try {
      const r = await createBoundPresentationFor(credentialId, names, challenge);
      onMade({ text: r.text, filename: r.filename, count: r.presentation.disclosures.length });
      toast("Holder-bound presentation created");
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 rounded-lg border border-border bg-surface-raised p-4" data-testid="holder-binding">
      <h4 className="flex items-center gap-2 font-medium">
        <Icon.Key className="size-4 text-brand-text" /> Holder binding (optional)
      </h4>
      <p className="text-sm text-fg-muted">
        A verifier who sends you a challenge can require proof that the presentation was made by the holder key the issuer bound to this credential, for that verifier, within a short time window. It proves control of the key — not who you are.
      </p>
      {binding.loading ? (
        <LoadingState label="Checking holder binding" />
      ) : binding.error ? (
        <ErrorState title="Holder binding unavailable">{binding.error}</ErrorState>
      ) : !binding.data ? (
        <Button variant="secondary" disabled={busy} onClick={() => void bind()}>
          {busy ? "Binding…" : "Create a holder key and ask the issuer to bind it"}
        </Button>
      ) : (
        <div className="space-y-3">
          <p className="text-sm">
            Bound to holder key <span className="digest">{binding.data.holderThumbprint.slice(0, 16)}…</span> (signed {binding.data.binding.createdAt.slice(0, 10)}).
          </p>
          <label htmlFor={challengeId} className="block text-sm font-medium">
            Verifier challenge (paste the JSON the verifier gave you)
          </label>
          <textarea
            id={challengeId}
            rows={4}
            value={challenge}
            onChange={(e) => setChallenge(e.target.value)}
            className="w-full min-w-0 rounded-md border border-border-strong bg-surface p-3 font-mono text-base sm:text-xs"
            placeholder='{"format":"veridocs-challenge/1","nonce":"…","verifierId":"https://…","issuedAt":"…","expiresAt":"…"}'
          />
          <Button disabled={busy || !challenge.trim() || names.length === 0} onClick={() => void present()}>
            <Icon.Privacy className="size-4" /> {names.length === 0 ? "Select attributes first" : "Create holder-bound presentation"}
          </Button>
        </div>
      )}
      {err ? <ErrorState title="Holder binding could not continue">{err}</ErrorState> : null}
    </div>
  );
}
