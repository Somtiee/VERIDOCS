"use client";

import { listCredentials, type StoredCredential } from "@/repositories/db";
import { useLocal } from "./use-local";
import { Icon } from "@/components/ui/icons";
import { formatDate } from "@/components/ui/layout";

/** Picks one of the credentials issued in this browser (synthetic documents). */
export function SyntheticPicker({ onPick, disabled }: { onPick: (c: StoredCredential) => void; disabled?: boolean }) {
  const { data, loading, error } = useLocal(() => listCredentials());
  // Same shell and height as the loaded list, so controls below do not jump (layout shift) when it arrives.
  if (loading)
    return (
      <div aria-busy="true" className="rounded-lg border border-border bg-surface-raised p-3">
        <p className="label-caps">Synthetic PDFs in this browser</p>
        <div className="skeleton mt-2 mb-1 h-16 rounded-md" />
      </div>
    );
  if (error) return null;
  const rows = data?.items ?? [];
  if (rows.length === 0) return null;
  return (
    <section aria-labelledby="synthetic-picker-title" className="rounded-lg border border-border bg-surface-raised p-3">
      <h3 id="synthetic-picker-title" className="label-caps">Synthetic PDFs in this browser</h3>
      <ul className="scrollbar-none mt-2 flex gap-2 relative overflow-x-auto pb-1">
        {rows.slice(0, 20).map((c) => (
          <li key={c.id}>
            <button
              type="button"
              onClick={() => onPick(c)}
              disabled={disabled}
              className="flex min-h-16 min-w-[14rem] max-w-[18rem] items-center gap-2.5 rounded-md border border-border bg-surface px-3 text-left hover:border-brand/50 hover:bg-brand-soft/30 disabled:opacity-60"
            >
              <Icon.Credential className="size-5 shrink-0 text-brand-text" />
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">{c.credential.credentialSubject.achievement.title}</span>
                <span className="block truncate text-xs text-fg-muted">
                  {c.credential.credentialSubject.name} · {formatDate(c.storedAt)}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
