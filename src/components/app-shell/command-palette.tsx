"use client";

import { useRouter } from "next/navigation";
import { useId, useMemo, useRef, useState } from "react";
import { Dialog } from "@/components/ui/dialog";
import { Icon } from "@/components/ui/icons";
import { POLICY_TEMPLATES } from "@/domain/policy/templates";
import { ALL_APP_ITEMS } from "./nav";

interface Entry {
  id: string;
  label: string;
  hint: string;
  href: string;
  haystack: string;
}

const ENTRIES: Entry[] = [
  ...ALL_APP_ITEMS.map((i) => ({ id: `nav-${i.href}`, label: i.label, hint: "Go to", href: i.href, haystack: `${i.label} ${i.keywords ?? ""}` })),
  ...POLICY_TEMPLATES.map((p) => ({ id: `pol-${p.id}`, label: p.name, hint: "Policy template", href: `/app/policies/${p.id}`, haystack: `${p.name} policy template circuit` })),
  { id: "pol-demo", label: "Policy revocation demo", hint: "Go to", href: "/app/policies/demo", haystack: "policy demo revoke degree circuit" },
  { id: "pub-home", label: "Public website", hint: "Go to", href: "/", haystack: "home landing marketing" },
  { id: "pub-docs", label: "Documentation", hint: "Go to", href: "/docs", haystack: "docs developer reference" },
  { id: "pub-demo", label: "Guided demo", hint: "Go to", href: "/demo", haystack: "tour walkthrough guided" },
];

/** Combobox + listbox command palette (WAI-ARIA APG pattern) inside an accessible modal. */
export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q ? ENTRIES.filter((e) => e.haystack.toLowerCase().includes(q) || e.label.toLowerCase().includes(q)) : ENTRIES;
    return list.slice(0, 12);
  }, [query]);
  const activeIndex = Math.min(active, Math.max(results.length - 1, 0));

  function close() {
    setQuery("");
    setActive(0);
    onClose();
  }

  function go(e: Entry | undefined) {
    if (!e) return;
    close();
    router.push(e.href);
  }

  return (
    <Dialog open={open} onClose={close} title="Search and commands" variant="top" hideTitle showClose={false}>
      <div className="-mt-2">
        <div className="flex items-center gap-2 rounded-xl border border-border-strong bg-bg px-3 focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-focus">
          <Icon.Search className="size-5 shrink-0 text-fg-muted" />
          <input
            ref={inputRef}
            autoFocus
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={results[activeIndex] ? `${listId}-${results[activeIndex].id}` : undefined}
            aria-label="Search pages, credentials and policies"
            placeholder="Search pages, credentials, policies…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((a) => Math.min(a + 1, results.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((a) => Math.max(a - 1, 0));
              } else if (e.key === "Enter") {
                e.preventDefault();
                go(results[activeIndex]);
              }
            }}
            className="h-12 w-full bg-transparent text-base focus-visible:outline-none placeholder:text-fg-muted"
          />
          <kbd className="rounded border border-border px-1.5 py-0.5 font-mono text-[0.65rem] text-fg-muted" aria-hidden="true">Esc</kbd>
        </div>
        <ul id={listId} role="listbox" aria-label="Results" className="mt-3 max-h-[50vh] overflow-y-auto">
          {results.length === 0 ? (
            <li role="option" aria-selected="false" aria-disabled="true" className="px-3 py-6 text-center text-sm text-fg-muted">
              No matches for “{query}”.
            </li>
          ) : (
            results.map((r, i) => (
              <li
                key={r.id}
                id={`${listId}-${r.id}`}
                role="option"
                aria-selected={i === activeIndex}
                onMouseMove={() => setActive(i)}
                onClick={() => go(r)}
                className={`flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm ${
                  i === activeIndex ? "bg-brand-soft text-fg" : "text-fg"
                }`}
              >
                <span className="min-w-0 truncate">{r.label}</span>
                <span className="shrink-0 label-caps">{r.hint}</span>
              </li>
            ))
          )}
        </ul>
        <p className="mt-3 border-t border-border pt-3 text-xs text-fg-muted">
          <kbd className="font-mono">↑</kbd> <kbd className="font-mono">↓</kbd> to move · <kbd className="font-mono">Enter</kbd> to open
        </p>
      </div>
    </Dialog>
  );
}
