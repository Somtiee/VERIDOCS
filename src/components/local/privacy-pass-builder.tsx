"use client";

import { useId, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { stashPresentation } from "@/client/handoff";
import { attributeLabel, exposureSummary, type HolderCommitment } from "@/domain/privacy/disclosure";
import { HolderBindingPanel } from "./holder-binding-panel";
import { createPresentationFor, ensureCommitment, listPassCandidates, privacyPassStats, type PassCandidate } from "@/services/privacy-pass";
import { Button, ButtonLink } from "@/components/ui/button";
import { ProportionBar } from "@/components/ui/chart";
import { Icon } from "@/components/ui/icons";
import { formatDate } from "@/components/ui/layout";
import { EmptyState, ErrorState, LoadingState, SuccessState } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { PrivacyLimitations, StepHeading } from "./privacy-pass-shared";
import { downloadBytes, errMsg, useLocal } from "./use-local";

const EMPLOYER_MINIMUM = ["institution", "qualification"];

/**
 * Holder workspace: choose a credential, choose attributes, preview exactly
 * what a verifier will learn, then export a presentation. Every value and
 * proof here is computed in this browser.
 */
export function PrivacyPassBuilder() {
  const toast = useToast();
  const router = useRouter();
  const credName = useId();
  const cands = useLocal(() => listPassCandidates());
  const stats = useLocal(() => privacyPassStats());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [holder, setHolder] = useState<HolderCommitment | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const [made, setMade] = useState<{ text: string; filename: string; attested: boolean; count: number; total: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const selected: PassCandidate | null = useMemo(() => cands.data?.find((c) => c.stored.id === selectedId) ?? null, [cands.data, selectedId]);
  const exposure = useMemo(() => (holder ? exposureSummary(holder, chosen, holder.issuerThumbprint) : null), [holder, chosen]);

  function pick(c: PassCandidate) {
    setSelectedId(c.stored.id);
    setHolder(c.commitment);
    setChosen([]);
    setMade(null);
    setErr(null);
  }

  async function commit() {
    const id = selectedId;
    if (!id) return;
    setBusy(true);
    setErr(null);
    try {
      setHolder(await ensureCommitment(id));
      cands.refresh();
      stats.refresh();
      toast("Commitment signed by the issuer key");
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  async function create() {
    const h = holder;
    if (!h || chosen.length === 0) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await createPresentationFor(h.credentialId, chosen);
      setMade({ text: r.text, filename: r.filename, attested: r.attested, count: r.presentation.disclosures.length, total: h.commitment.leafCount });
      stats.refresh();
      toast("Presentation created");
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  const toggle = (name: string) => {
    setMade(null);
    setChosen((cur) => (cur.includes(name) ? cur.filter((n) => n !== name) : [...cur, name]));
  };

  if (cands.loading) return <LoadingState label="Loading credentials" />;
  if (cands.error) return <ErrorState title="Local storage is unavailable">{cands.error}</ErrorState>;
  const list = cands.data ?? [];

  return (
    <div className="space-y-8">
      <section aria-labelledby="pp-stats-title">
        <h2 id="pp-stats-title" className="sr-only">PrivacyPass activity in this browser</h2>
        <ol className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-2 lg:grid-cols-4" data-testid="pp-stats">
          {[
            ["Credentials in this browser", list.length, "Candidates for a PrivacyPass"],
            ["Commitments signed", stats.data?.commitments ?? "…", "Salted Merkle roots held here"],
            ["Presentations created", stats.data?.presentationsCreated ?? "…", "From the activity log"],
            ["Presentations verified", stats.data?.presentationsVerified ?? "…", stats.data ? Object.entries(stats.data.verifiedOutcomes).map(([k, v]) => `${v} ${k.toLowerCase().replace("_", " ")}`).join(" · ") || "None yet" : ""],
          ].map(([label, value, hint]) => (
            <li key={String(label)} className="bg-surface-raised p-4">
              <p className="label-caps">{label}</p>
              <p className="mt-1 font-display text-3xl font-semibold tabular-nums">{value}</p>
              <p className="mt-1 text-xs text-fg-muted">{hint}</p>
            </li>
          ))}
        </ol>
      </section>

      {list.length === 0 ? (
        <EmptyState
          title="No credentials in this browser yet"
          icon={<Icon.Privacy className="size-6" />}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <ButtonLink href="/app/settings">Seed synthetic demo data</ButtonLink>
              <ButtonLink href="/app/issue" variant="secondary">Issue a credential</ButtonLink>
            </div>
          }
        >
          PrivacyPass works on credentials whose issuer committed to their attributes. Issue or seed a synthetic credential first.
        </EmptyState>
      ) : (
        <div className="grid grid-cols-1 gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-8">
            {/* Step 1 */}
            <section aria-labelledby="pp-step1" className="space-y-3">
              <StepHeading n={1} id="pp-step1">Choose a credential</StepHeading>
              <fieldset className="min-w-0">
                <legend className="sr-only">Credential to present</legend>
                <ul className="space-y-2">
                  {list.map((c) => {
                    const cr = c.stored.credential;
                    const id = `${credName}-${c.stored.id}`;
                    return (
                      <li key={c.stored.id}>
                        <label htmlFor={id} className={`flex min-h-14 cursor-pointer items-start gap-3 rounded-lg border bg-surface-raised p-3 hover:bg-surface-muted/60 ${selectedId === c.stored.id ? "border-brand ring-1 ring-brand" : "border-border"}`}>
                          <input id={id} type="radio" name={credName} className="mt-1 size-4 accent-[var(--brand)]" checked={selectedId === c.stored.id} onChange={() => pick(c)} />
                          <span className="min-w-0 flex-1">
                            <span className="block font-medium">{cr.credentialSubject.achievement.title}</span>
                            <span className="block text-sm text-fg-muted">
                              {cr.credentialSubject.name} · {cr.issuer.name} · v{cr.version}
                            </span>
                            <span className="mt-1.5 flex flex-wrap gap-1.5 text-xs">
                              {c.commitment ? (
                                <span className="inline-flex items-center gap-1 rounded-full border border-state-verified/40 px-2 py-0.5 text-state-verified">
                                  <Icon.Check className="size-3" /> Commitment ready
                                </span>
                              ) : c.canCommit ? (
                                <span className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-fg-muted">
                                  <Icon.Lock className="size-3" /> Issuer key in this browser
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-fg-muted">No commitment available</span>
                              )}
                              {c.revoked ? <span className="inline-flex items-center gap-1 rounded-full border border-state-revoked/40 px-2 py-0.5 text-state-revoked"><Icon.Close className="size-3" /> Revoked</span> : null}
                            </span>
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </fieldset>
              {selected && !holder ? (
                <div className="rounded-lg border border-border bg-surface-raised p-4 text-sm">
                  {selected.canCommit ? (
                    <>
                      <p className="text-fg-muted">
                        No commitment exists yet. The issuer salts each attribute with 16 random bytes, builds an RFC 9162 Merkle tree and signs its root with the issuing key held in this browser.
                      </p>
                      <Button className="mt-3" disabled={busy} onClick={() => void commit()}>
                        <Icon.Lock className="size-4" /> {busy ? "Signing…" : "Sign commitment with the issuer key"}
                      </Button>
                    </>
                  ) : (
                    <p className="text-fg-muted">The issuing key is not in this browser, so no commitment can be signed for this credential. A holder would request one from the issuer.</p>
                  )}
                </div>
              ) : null}
            </section>

            {/* Step 2 */}
            {holder ? (
              <section aria-labelledby="pp-step2" className="space-y-3">
                <StepHeading n={2} id="pp-step2">Choose what to disclose</StepHeading>
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" variant="secondary" onClick={() => { setMade(null); setChosen(EMPLOYER_MINIMUM.filter((n) => holder.attributes.some((a) => a.name === n))); }}>
                    Institution + qualification only
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => { setMade(null); setChosen([]); }}>
                    Clear selection
                  </Button>
                  <p className="ml-auto text-sm text-fg-muted" aria-live="polite">
                    {chosen.length} of {holder.attributes.length} selected
                  </p>
                </div>
                <fieldset className="min-w-0">
                  <legend className="sr-only">Attributes to disclose</legend>
                  <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface-raised">
                    {holder.attributes.map((a) => {
                      const id = `${credName}-attr-${a.index}`;
                      const on = chosen.includes(a.name);
                      return (
                        <li key={a.name}>
                          <label htmlFor={id} className="flex min-h-12 cursor-pointer items-start gap-3 px-4 py-3 hover:bg-surface-muted/50">
                            <input id={id} type="checkbox" className="mt-1 size-4 accent-[var(--brand)]" checked={on} onChange={() => toggle(a.name)} />
                            <span className="min-w-0 flex-1">
                              <span className="block text-sm font-medium">{attributeLabel(a.name)}</span>
                              <span className="block break-words text-sm text-fg-muted">{a.value}</span>
                            </span>
                            <span className={`shrink-0 text-xs font-semibold uppercase tracking-wider ${on ? "text-state-verified" : "text-fg-subtle"}`}>{on ? "Disclose" : "Withhold"}</span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </fieldset>
              </section>
            ) : null}
          </div>

          <div className="min-w-0 space-y-8">
            {/* Step 3 */}
            {holder && exposure ? (
              <section aria-labelledby="pp-step3" className="space-y-4">
                <StepHeading n={3} id="pp-step3">Preview and privacy exposure</StepHeading>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="min-w-0 rounded-lg border border-border bg-surface-raised p-4" data-testid="pp-preview-disclosed">
                    <h3 className="label-caps">The verifier will see</h3>
                    {exposure.disclosed.length === 0 ? (
                      <p className="mt-2 text-sm text-fg-muted">Nothing selected yet.</p>
                    ) : (
                      <dl className="mt-2 space-y-2 text-sm">
                        {exposure.disclosed.map((d) => (
                          <div key={d.name}>
                            <dt className="text-fg-muted">{d.label}</dt>
                            <dd className="break-words font-medium">{d.value}</dd>
                          </div>
                        ))}
                      </dl>
                    )}
                  </div>
                  <div className="min-w-0 rounded-lg border border-border bg-surface-raised p-4">
                    <h3 className="label-caps">Withheld ({exposure.withheld.length})</h3>
                    <ul className="mt-2 space-y-1 text-sm text-fg-muted">
                      {exposure.withheld.map((w) => (
                        <li key={w.name} className="flex items-center gap-2">
                          <Icon.Lock className="size-3.5 shrink-0" /> {w.label}
                        </li>
                      ))}
                    </ul>
                    <p className="mt-2 text-xs text-fg-subtle">Values and salts stay in this browser. At most a salted leaf hash appears as a proof sibling.</p>
                  </div>
                </div>
                <ProportionBar
                  title="Privacy exposure"
                  caption={`${exposure.disclosed.length} of ${exposure.total} committed attributes disclosed`}
                  data={[
                    { label: "Disclosed", value: exposure.disclosed.length, color: "var(--state-expired)" },
                    { label: "Withheld", value: exposure.withheld.length, color: "var(--state-verified)" },
                  ]}
                  unit="Attributes"
                />
                <div className="rounded-lg border border-border bg-surface-raised p-4">
                  <h3 className="font-medium">Always revealed by any presentation</h3>
                  <dl className="mt-3 space-y-3 text-sm">
                    {exposure.alwaysRevealed.map((x) => (
                      <div key={x.label}>
                        <dt className="font-medium">{x.label}</dt>
                        <dd className="digest break-all text-fg">{x.value}</dd>
                        <dd className="text-xs text-fg-muted">{x.why}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
                <div role="note" className="rounded-lg border border-state-expired/40 bg-surface-raised p-4 text-sm">
                  <p className="flex items-center gap-2 font-medium"><Icon.Alert className="size-4 shrink-0 text-state-expired" /> Correlation and identity</p>
                  <p className="mt-1 text-fg-muted">
                    Every presentation from this commitment carries the same credential id and root, so verifiers who compare notes can link them. A valid proof shows the issuer committed to these values; it does not show that whoever presents them is the person they describe.
                  </p>
                </div>
              </section>
            ) : null}

            {/* Step 4 */}
            {holder ? (
              <section aria-labelledby="pp-step4" className="space-y-3">
                <StepHeading n={4} id="pp-step4">Create and export</StepHeading>
                <Button size="lg" className="w-full" disabled={busy || chosen.length === 0} onClick={() => void create()}>
                  <Icon.Privacy className="size-5" /> {busy ? "Creating…" : chosen.length === 0 ? "Select at least one attribute" : `Create presentation (${chosen.length} attribute${chosen.length === 1 ? "" : "s"})`}
                </Button>
                {made ? (
                  <div className="space-y-3" data-testid="pp-made">
                    <SuccessState title="Presentation ready">
                      {made.count} of {made.total} attributes disclosed · {(made.text.length / 1024).toFixed(1)} KB ·{" "}
                      {made.attested ? "includes a fresh issuer-signed status attestation" : "no status attestation (verifiers will see revocation status as unknown or revoked)"}.
                    </SuccessState>
                    <div className="flex flex-wrap gap-2">
                      <Button variant="secondary" onClick={() => downloadBytes(made.filename, new TextEncoder().encode(made.text), "application/json")}>
                        <Icon.Upload className="size-4 rotate-180" /> Download presentation
                      </Button>
                      <Button
                        variant="ghost"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(made.text);
                            toast("Presentation JSON copied");
                          } catch {
                            toast("Copy is not available here; use Download", "error");
                          }
                        }}
                      >
                        <Icon.Copy className="size-4" /> Copy JSON
                      </Button>
                      <Button
                        variant="ghost"
                        onClick={() => {
                          stashPresentation(made.text);
                          router.push("/app/privacy-pass/verify");
                        }}
                      >
                        <Icon.Verify className="size-4" /> Open in verifier
                      </Button>
                    </div>
                    <details className="rounded-lg border border-border bg-surface-raised">
                      <summary className="flex min-h-11 cursor-pointer items-center px-4 text-sm font-medium">View the exported JSON ({made.filename})</summary>
                      <pre className="max-h-80 overflow-auto border-t border-border p-4 text-xs leading-relaxed"><code>{made.text}</code></pre>
                    </details>
                  </div>
                ) : null}
                <HolderBindingPanel
                  credentialId={holder.credentialId}
                  names={chosen}
                  onMade={(r) => {
                    setMade({ text: r.text, filename: r.filename, attested: true, count: r.count, total: holder.commitment.leafCount });
                    stats.refresh();
                  }}
                />
                {holder ? <p className="text-xs text-fg-subtle">Commitment signed {formatDate(holder.commitment.createdAt)} · root <span className="digest">{holder.commitment.root.slice(0, 16)}…</span></p> : null}
              </section>
            ) : null}

            {err ? <ErrorState title="PrivacyPass could not continue">{err}</ErrorState> : null}
            <PrivacyLimitations />
          </div>
        </div>
      )}
    </div>
  );
}
