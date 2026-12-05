"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useId, useMemo, useState } from "react";
import { Dialog } from "@/components/ui/dialog";
import { Icon } from "@/components/ui/icons";

export interface DocIndexEntry {
  slug: string;
  title: string;
  summary: string;
  group: string;
  text: string;
}

function search(index: DocIndexEntry[], q: string) {
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  return index
    .map((d) => {
      const title = d.title.toLowerCase();
      const body = `${d.summary} ${d.text}`.toLowerCase();
      let score = 0;
      for (const t of terms) {
        if (title.includes(t)) score += 5;
        else if (body.includes(t)) score += 1;
        else return null;
      }
      return { d, score };
    })
    .filter((x): x is { d: DocIndexEntry; score: number } => !!x)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.d);
}

export function DocsSearch({ index, onNavigate, autoFocus = false }: { index: DocIndexEntry[]; onNavigate?: () => void; autoFocus?: boolean }) {
  const id = useId();
  const [q, setQ] = useState("");
  const results = useMemo(() => search(index, q), [index, q]);
  return (
    <div role="search" className="min-w-0">
      <label htmlFor={id} className="sr-only">
        Search documentation
      </label>
      <div className="relative">
        <Icon.Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-muted" />
        <input
          id={id}
          type="search"
          value={q}
          autoFocus={autoFocus}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search docs…"
          className="h-11 w-full min-w-0 rounded-md border border-border-strong bg-surface-raised pl-9 pr-3 text-base sm:text-sm"
        />
      </div>
      {q.trim() ? (
        <div aria-live="polite" className="mt-2">
          {results.length === 0 ? (
            <p className="px-1 text-sm text-fg-muted">No matches for “{q}”.</p>
          ) : (
            <ul className="space-y-1" aria-label="Search results">
              {results.slice(0, 8).map((r) => (
                <li key={r.slug}>
                  <Link href={`/docs/${r.slug}`} onClick={onNavigate} className="block min-h-11 rounded-md px-2 py-1.5 hover:bg-surface-muted">
                    <span className="block text-sm font-medium">{r.title}</span>
                    <span className="block text-xs text-fg-muted">{r.summary}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}

function NavTree({ index, groups, onNavigate }: { index: DocIndexEntry[]; groups: string[]; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <div className="space-y-4">
      {groups.map((g) => (
        <div key={g}>
          <p className="mb-1 px-2 label-caps">{g}</p>
          <ul className="space-y-0.5">
            {index
              .filter((d) => d.group === g)
              .map((d) => {
                const active = pathname === `/docs/${d.slug}`;
                return (
                  <li key={d.slug}>
                    <Link
                      href={`/docs/${d.slug}`}
                      onClick={onNavigate}
                      aria-current={active ? "page" : undefined}
                      className={`flex min-h-9 items-center rounded-md px-2 text-sm ${active ? "bg-brand-soft font-semibold text-fg" : "text-fg-muted hover:bg-surface-muted hover:text-fg"}`}
                    >
                      {d.title}
                    </Link>
                  </li>
                );
              })}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** Desktop sidebar + mobile "Browse docs" sheet. */
export function DocsNav({ index, groups }: { index: DocIndexEntry[]; groups: string[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="lg:hidden">
        <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" className="inline-flex min-h-11 items-center gap-2 rounded-md border border-border bg-surface px-3 text-sm font-medium">
          <Icon.Menu className="size-4" /> Browse docs
        </button>
        <Dialog open={open} onClose={() => setOpen(false)} title="Documentation" variant="sheet">
          <div className="space-y-4">
            <DocsSearch index={index} onNavigate={() => setOpen(false)} />
            <nav aria-label="Documentation sections (mobile)">
              <NavTree index={index} groups={groups} onNavigate={() => setOpen(false)} />
            </nav>
          </div>
        </Dialog>
      </div>
      <aside className="hidden lg:block">
        <div className="sticky top-20 max-h-[calc(100dvh-6rem)] space-y-4 overflow-y-auto pb-6 pr-2">
          <DocsSearch index={index} />
          <nav aria-label="Documentation sections">
            <NavTree index={index} groups={groups} />
          </nav>
        </div>
      </aside>
    </>
  );
}
