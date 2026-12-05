"use client";

import { useEffect, useState } from "react";
import { setActiveOrg, useActiveOrg } from "@/client/active-org";
import { Menu, type MenuItem } from "@/components/ui/menu";
import type { Organization } from "@/repositories/db";
import { organizationSummaries } from "@/services/organizations";

const initials = (name: string) =>
  name
    .replace(/\(fictional\)/i, "")
    .split(/\s+/)
    .filter((w) => /^[A-Za-z]/.test(w))
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join("") || "—";

export const ORGS_CHANGED = "veridocs:orgs-changed";
export const notifyOrgsChanged = () => window.dispatchEvent(new Event(ORGS_CHANGED));

/** Switches the organisation the app views are scoped to (a view filter, not an access boundary). */
export function OrgSwitcher({ collapsed = false, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  const active = useActiveOrg();
  const [orgs, setOrgs] = useState<Organization[] | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let live = true;
    organizationSummaries().then(
      (r) => {
        if (live) setOrgs(r.items);
      },
      () => {
        if (live) setOrgs([]);
      },
    );
    const refresh = () => setTick((t) => t + 1);
    window.addEventListener(ORGS_CHANGED, refresh);
    return () => {
      live = false;
      window.removeEventListener(ORGS_CHANGED, refresh);
    };
  }, [tick]);

  const current = orgs?.find((o) => o.id === active) ?? null;
  // A stale preference (deleted organisation) falls back to "All organisations".
  useEffect(() => {
    if (orgs && active && !orgs.some((o) => o.id === active)) setActiveOrg(null);
  }, [orgs, active]);

  const name = current ? current.name : "All organisations";
  const sub = current
    ? current.workspace === "demo"
      ? "Guided demo workspace · fictional"
      : `${current.kind} · fictional`
    : orgs
      ? `${orgs.length} organisation${orgs.length === 1 ? "" : "s"} in this browser`
      : "Loading…";
  const items: MenuItem[] = [
    { label: "All organisations", description: "Every record in this browser", checked: !active, onSelect: () => setActiveOrg(null) },
    ...(orgs ?? []).map((o) => ({ label: o.name, description: o.workspace === "demo" ? "Guided demo workspace" : o.domain, checked: o.id === active, onSelect: () => setActiveOrg(o.id) })),
    { label: "Manage organisations", description: "Create, edit, export or delete", href: "/app/organizations", onSelect: onNavigate },
  ];

  return (
    <Menu
      label={`Organisation: ${name}`}
      nameFromContent
      selectable
      menuClassName="w-[min(20rem,calc(100vw-1rem))]"
      triggerClassName={`flex w-full min-h-12 items-center gap-2.5 rounded-md border border-border bg-surface-raised px-2.5 text-left transition-colors hover:border-border-strong ${collapsed ? "justify-center px-0" : ""}`}
      trigger={
        <>
          <span aria-hidden="true" className="inline-flex size-8 shrink-0 items-center justify-center rounded-md bg-band font-display text-sm font-semibold text-band-fg">
            {current ? initials(current.name) : "All"}
          </span>
          {collapsed ? (
            <span className="sr-only">Organisation: {name}</span>
          ) : (
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{name}</span>
              <span className="block truncate text-xs text-fg-muted">{sub}</span>
            </span>
          )}
        </>
      }
      items={items}
    />
  );
}
