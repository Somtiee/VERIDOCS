"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/icons";
import { PreviewBadge } from "@/components/ui/preview";

const CLAIMS = [
  { key: "issuer", label: "Issuer", value: "Northbridge Institute of Technology (fictional)", locked: true },
  { key: "kind", label: "Credential type", value: "Degree" },
  { key: "level", label: "Level", value: "Bachelor" },
  { key: "fieldOfStudy", label: "Field of study", value: "Applied Computing" },
  { key: "title", label: "Award title", value: "BSc Applied Computing" },
  { key: "grade", label: "Grade", value: "First Class" },
  { key: "awardedOn", label: "Awarded on", value: "10 Jan 2026" },
  { key: "name", label: "Holder name", value: "Avery Quill (synthetic)" },
] as const;
type Key = (typeof CLAIMS)[number]["key"];

const PRESETS: { label: string; keys: Key[] }[] = [
  { label: "Employer minimum", keys: ["issuer", "kind", "level"] },
  { label: "Admissions", keys: ["issuer", "kind", "level", "fieldOfStudy", "grade"] },
  { label: "Everything", keys: CLAIMS.map((c) => c.key) },
];

/**
 * Selective disclosure illustration. Revealed attributes are shown with the
 * claim; withheld attributes appear only as sealed commitments. The salted-hash
 * cryptography runs in the app (/app/privacy-pass); this marketing widget is an
 * illustration only, so it is labelled as such.
 */
export function PrivacyPassDemo({ showExplainer = true }: { showExplainer?: boolean }) {
  const [shared, setShared] = useState<Set<Key>>(new Set(PRESETS[0].keys));
  const toggle = (k: Key) =>
    setShared((s) => {
      const n = new Set(s);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  const withheld = CLAIMS.filter((c) => !shared.has(c.key));

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <fieldset className="min-w-0 rounded-lg border border-border bg-surface-raised p-4 sm:p-5">
          <legend className="px-1 label-caps">Holder · choose what to share</legend>
          <div className="mb-3 flex flex-wrap gap-1.5">
            {PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => setShared(new Set(p.keys))}
                className="min-h-9 rounded-md border border-border px-2.5 text-xs font-medium text-fg-muted hover:border-border-strong hover:text-fg"
              >
                {p.label}
              </button>
            ))}
          </div>
          <ul className="space-y-1.5">
            {CLAIMS.map((c) => {
              const on = shared.has(c.key);
              const locked = "locked" in c;
              return (
                <li key={c.key}>
                  <label
                    className={`flex min-h-12 items-center gap-3 rounded-md border px-3 py-2 transition-colors ${
                      on ? "border-brand/50 bg-brand-soft/70" : "border-border hover:bg-surface-muted"
                    } ${locked ? "cursor-not-allowed" : "cursor-pointer"}`}
                  >
                    <input type="checkbox" role="switch" className="size-4 shrink-0 accent-[var(--brand)]" checked={on} disabled={locked} onChange={() => toggle(c.key)} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium">{c.label}</span>
                      <span className={`block truncate text-xs ${on ? "text-fg-muted" : "text-fg-subtle"}`}>{c.value}</span>
                    </span>
                    {on ? <Icon.Eye className="size-4 shrink-0 text-brand-text" /> : <Icon.Lock className="size-4 shrink-0 text-fg-subtle" />}
                  </label>
                </li>
              );
            })}
          </ul>
          <p className="mt-3 text-xs text-fg-muted">The issuer is always disclosed so the signature can be checked.</p>
        </fieldset>

        <div className="flex min-w-0 flex-col rounded-lg border border-border bg-band p-4 text-band-fg sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.1em] text-band-muted">Verifier receives</p>
            <PreviewBadge label="Illustration" />
          </div>
          <ul className="mt-4 space-y-2" aria-live="polite" aria-label="Disclosed attributes">
            {CLAIMS.filter((c) => shared.has(c.key)).map((c) => (
              <li key={c.key} className="flex animate-fade items-start gap-3 rounded-md bg-white/[0.06] px-3 py-2.5">
                <Icon.Check className="mt-0.5 size-4 shrink-0 text-[#5fd3c4]" />
                <span className="min-w-0">
                  <span className="block text-xs text-band-muted">{c.label}</span>
                  <span className="block break-words text-sm font-medium">{c.value}</span>
                </span>
              </li>
            ))}
          </ul>
          {withheld.length ? (
            <ul className="mt-2 space-y-2" aria-label="Withheld attributes">
              {withheld.map((c) => (
                <li key={c.key} className="flex items-center gap-3 rounded-md border border-dashed border-white/20 px-3 py-2">
                  <Icon.Lock className="size-4 shrink-0 text-band-muted" />
                  <span className="flex-1 text-xs text-band-muted">{c.label}</span>
                  <span className="text-xs tracking-widest text-band-muted">
                    <span aria-hidden="true">●●●●●●</span>
                    <span className="sr-only">sealed</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          <p className="mt-auto pt-4 text-xs text-band-muted">
            {shared.size} revealed · {withheld.length} sealed as salted SHA-256 commitments
          </p>
        </div>
      </div>

      {showExplainer ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-lg border border-border bg-surface p-4">
            <p className="flex items-center gap-2 font-medium text-state-verified">
              <Icon.Check className="size-4" /> What it proves
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-fg-muted">
              <li>Each revealed claim is one the issuer signed, unchanged.</li>
              <li>Hidden claims exist in the signed credential but stay unreadable.</li>
            </ul>
          </div>
          <div className="rounded-lg border border-border bg-surface p-4">
            <p className="flex items-center gap-2 font-medium text-state-untrusted">
              <Icon.Alert className="size-4" /> What it does not prove
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-fg-muted">
              <li>It is not anonymous: presentations of one credential can be linked.</li>
              <li>It is not a zero-knowledge proof; it cannot prove “grade at least 2:1” without revealing the grade.</li>
            </ul>
          </div>
        </div>
      ) : null}
    </div>
  );
}
