"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { BrandMark, Logo } from "@/components/brand/logo";
import { ThemeSelect } from "@/components/theme-toggle";
import { Dialog } from "@/components/ui/dialog";
import { Icon } from "@/components/ui/icons";
import { CommandPalette } from "./command-palette";
import { WalletChip } from "@/components/wallet/wallet";
import { NotificationBell } from "./notification-bell";
import { OrgSwitcher } from "./org-switcher";
import { ALL_APP_ITEMS, APP_NAV, BOTTOM_NAV, breadcrumbs, isActive } from "./nav";

export const SIDEBAR_KEY = "veridocs-sidebar";
const sidebarListeners = new Set<() => void>();
const readCollapsed = () => {
  try {
    return localStorage.getItem(SIDEBAR_KEY) === "collapsed";
  } catch {
    return false;
  }
};
function subscribeSidebar(cb: () => void) {
  sidebarListeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    sidebarListeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}
function setCollapsed(v: boolean) {
  try {
    if (v) localStorage.setItem(SIDEBAR_KEY, "collapsed");
    else localStorage.removeItem(SIDEBAR_KEY);
  } catch {
    /* ignore */
  }
  sidebarListeners.forEach((l) => l());
}

function NavList({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <div className="space-y-4">
      {APP_NAV.map((g) => (
        <div key={g.group}>
          <p className={`mb-1 px-3 label-caps ${collapsed ? "sr-only" : ""}`}>{g.group}</p>
          <ul className="space-y-0.5">
            {g.items.map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    title={collapsed ? item.label : undefined}
                    className={`group relative flex min-h-9 items-center gap-3 rounded-md px-3 text-[0.92rem] transition-colors ${
                      active ? "bg-brand-soft font-semibold text-fg" : "text-fg-muted hover:bg-surface-muted hover:text-fg"
                    } ${collapsed ? "justify-center px-0" : ""}`}
                  >
                    {active ? <span aria-hidden="true" className="absolute inset-y-2 left-0 w-[3px] rounded-full bg-brand" /> : null}
                    <item.icon className={`size-[18px] shrink-0 ${active ? "text-brand-text" : ""}`} />
                    <span className={collapsed ? "sr-only" : ""}>{item.label}</span>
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

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const collapsed = useSyncExternalStore(subscribeSidebar, readCollapsed, () => false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const trail = breadcrumbs(pathname);
  const current = trail[trail.length - 1];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const moreActive = !BOTTOM_NAV.some((h) => isActive(pathname, h));
  const secondary = ALL_APP_ITEMS.filter((i) => !(BOTTOM_NAV as readonly string[]).includes(i.href));

  return (
    <>
      <div className="flex min-h-dvh">
        {/* Desktop sidebar */}
        <aside
          aria-label="Application"
          data-collapsed={collapsed}
          className={`sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-border bg-surface transition-[width] duration-200 lg:flex ${collapsed ? "w-[4.75rem]" : "w-64"}`}
        >
          <div className={`flex h-16 shrink-0 items-center ${collapsed ? "justify-center" : "px-4"}`}>
            {collapsed ? (
              <Link href="/app" aria-label="VERIDOCS dashboard" className="inline-flex size-11 items-center justify-center">
                <BrandMark className="size-8" />
              </Link>
            ) : (
              <Logo href="/app" />
            )}
          </div>
          <div className="px-3 pb-3">
            <OrgSwitcher collapsed={collapsed} />
          </div>
          <nav aria-label="Application sections" className="flex-1 overflow-y-auto px-3 py-3">
            <NavList collapsed={collapsed} />
          </nav>
          <div className="border-t border-border p-3">
            <button
              type="button"
              onClick={() => setCollapsed(!collapsed)}
              aria-expanded={!collapsed}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className={`flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-sm text-fg-muted hover:bg-surface-muted hover:text-fg ${collapsed ? "justify-center px-0" : ""}`}
            >
              {collapsed ? <Icon.ChevronRight className="size-[18px]" /> : <Icon.ChevronLeft className="size-[18px]" />}
              {!collapsed && <span>Collapse</span>}
            </button>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 border-b border-border bg-bg/92 backdrop-blur">
            <div className="flex h-16 items-center gap-2 px-4 sm:px-6 lg:px-8">
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <span className="shrink-0 lg:hidden">
                  <Logo href="/app" compact />
                </span>
                <nav aria-label="Breadcrumb" className="min-w-0 flex-1 overflow-hidden">
                  <ol className="hidden items-center gap-1.5 text-sm text-fg-muted md:flex">
                    {trail.map((c, i) => (
                      <li key={c.href} className="flex min-w-0 items-center gap-1.5">
                        {i > 0 ? <Icon.ChevronRight aria-hidden="true" className="size-3.5 shrink-0" /> : null}
                        {i === trail.length - 1 ? (
                          <span aria-current="page" className="truncate font-medium text-fg">
                            {c.label}
                          </span>
                        ) : (
                          <Link href={c.href} className="block truncate py-0.5 leading-5 hover:text-fg hover:underline">
                            {c.label}
                          </Link>
                        )}
                      </li>
                    ))}
                  </ol>
                  <p className="truncate text-[0.95rem] font-semibold md:hidden">{current.label}</p>
                </nav>
              </div>
              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                aria-haspopup="dialog"
                className="hidden h-11 w-64 items-center gap-2 rounded-md border border-border bg-surface px-3 text-sm text-fg-muted transition-colors hover:border-border-strong md:flex"
              >
                <Icon.Search className="size-4 shrink-0" />
                <span className="truncate">Search…</span>
                <kbd className="ml-auto shrink-0 rounded border border-border px-1.5 py-0.5 text-[0.65rem] font-medium">Ctrl K</kbd>
              </button>
              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                aria-haspopup="dialog"
                aria-label="Search"
                className="inline-flex size-11 shrink-0 items-center justify-center rounded-md border border-border bg-surface md:hidden"
              >
                <Icon.Search className="size-5" />
              </button>
              <WalletChip />
              <NotificationBell />
              <ThemeSelect className="shrink-0" />
            </div>
          </header>

          <main id="main" className="flex-1 px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-6 sm:px-6 lg:px-10 lg:pb-10 lg:pt-8">
            <div className="mx-auto w-full max-w-6xl">{children}</div>
          </main>
        </div>
      </div>

      {/* Mobile bottom navigation */}
      <nav aria-label="Primary" className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface/95 pb-safe backdrop-blur lg:hidden">
        <ul className="mx-auto grid max-w-lg grid-cols-5">
          {BOTTOM_NAV.map((href) => {
            const item = ALL_APP_ITEMS.find((i) => i.href === href)!;
            const active = isActive(pathname, href);
            const label = href === "/app" ? "Home" : item.label;
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-[0.68rem] font-medium transition-colors ${active ? "text-brand-text" : "text-fg-muted"}`}
                >
                  <span className={`inline-flex h-7 w-12 items-center justify-center rounded-full transition-colors ${active ? "bg-brand-soft" : ""}`}>
                    <item.icon className="size-5" />
                  </span>
                  {label}
                </Link>
              </li>
            );
          })}
          <li>
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              aria-haspopup="dialog"
              className={`flex min-h-14 w-full flex-col items-center justify-center gap-0.5 text-[0.68rem] font-medium ${moreActive ? "text-brand-text" : "text-fg-muted"}`}
            >
              <span className={`inline-flex h-7 w-12 items-center justify-center rounded-full ${moreActive ? "bg-brand-soft" : ""}`}>
                <Icon.Menu className="size-5" />
              </span>
              More
            </button>
          </li>
        </ul>
      </nav>

      <Dialog open={moreOpen} onClose={() => setMoreOpen(false)} title="More" variant="sheet">
        <ul className="grid grid-cols-3 gap-2" aria-label="More sections">
          {secondary.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={() => setMoreOpen(false)}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-h-20 flex-col items-center justify-center gap-1.5 rounded-lg border px-2 text-center text-xs font-medium ${active ? "border-brand bg-brand-soft" : "border-border hover:bg-surface-muted"}`}
                >
                  <item.icon className="size-5 text-brand-text" />
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
        <div className="mt-5 space-y-3">
          <OrgSwitcher onNavigate={() => setMoreOpen(false)} />
          <Link href="/" onClick={() => setMoreOpen(false)} className="inline-flex min-h-11 items-center rounded-md px-3 text-sm text-brand-text hover:bg-surface-muted">
            Website
          </Link>
        </div>
      </Dialog>
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </>
  );
}
