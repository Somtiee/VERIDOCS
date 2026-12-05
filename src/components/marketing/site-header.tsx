"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Logo } from "@/components/brand/logo";
import { ThemeSelect } from "@/components/theme-toggle";
import { ButtonLink } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Icon } from "@/components/ui/icons";
import { Menu } from "@/components/ui/menu";

export const SOLUTIONS = [
  { href: "/for-universities", label: "Universities", description: "Issue, version and revoke signed credentials", icon: <Icon.Building className="size-5" /> },
  { href: "/for-employers", label: "Employers", description: "Verify applicants with evidence and policy", icon: <Icon.Briefcase className="size-5" /> },
  { href: "/#solution-training", label: "Training institutions", description: "Course completions and micro-credentials", icon: <Icon.Book className="size-5" /> },
  { href: "/#solution-associations", label: "Professional associations", description: "Memberships that expire and renew", icon: <Icon.Issuers className="size-5" /> },
  { href: "/for-developers", label: "Developers", description: "Schemas, primitives and circuits", icon: <Icon.Code className="size-5" /> },
];

export const MARKETING_NAV = [
  { href: "/#product", label: "Product" },
  { href: "/how-it-works", label: "How it works" },
  { href: "/docs", label: "Docs" },
  { href: "/security", label: "Security" },
];

export function SiteHeader() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const linkCls = (href: string) =>
    `inline-flex min-h-11 items-center rounded-md px-3 text-[0.92rem] transition-colors ${
      pathname === href ? "font-semibold text-fg" : "text-fg-muted hover:text-fg"
    }`;

  return (
    <header
      className={`sticky top-0 z-40 transition-[background-color,border-color,box-shadow] duration-200 ${
        scrolled ? "border-b border-border bg-bg/92 shadow-xs backdrop-blur" : "border-b border-transparent bg-bg"
      }`}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <Logo />
        <nav aria-label="Main" className="hidden lg:block">
          <ul className="flex items-center gap-0.5">
            <li>
              <Link href="/#product" className={linkCls("/#product")}>
                Product
              </Link>
            </li>
            <li>
              <Menu
                label="Solutions"
                nameFromContent
                trigger={
                  <span className="inline-flex items-center gap-1">
                    Solutions <Icon.ChevronRight className="size-3.5 rotate-90" />
                  </span>
                }
                triggerClassName="inline-flex min-h-11 items-center rounded-md px-3 text-[0.92rem] text-fg-muted transition-colors hover:text-fg aria-expanded:text-fg"
                menuClassName="w-80"
                items={SOLUTIONS}
              />
            </li>
            {MARKETING_NAV.slice(1).map((n) => (
              <li key={n.href}>
                <Link href={n.href} aria-current={pathname === n.href ? "page" : undefined} className={linkCls(n.href)}>
                  {n.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex items-center gap-2">
          <ThemeSelect />
          <span className="hidden sm:inline-flex">
            <ButtonLink href="/app" size="sm" className="h-11">
              <Icon.Wallet className="size-4" /> Connect wallet
            </ButtonLink>
          </span>
          <button
            type="button"
            className="inline-flex size-11 items-center justify-center rounded-md border border-border bg-surface lg:hidden"
            aria-haspopup="dialog"
            aria-label="Open menu"
            onClick={() => setOpen(true)}
          >
            <Icon.Menu className="size-5" />
          </button>
        </div>
      </div>

      <Dialog open={open} onClose={() => setOpen(false)} title="Menu" variant="drawer-right"
        footer={
          <div className="grid grid-cols-2 gap-2">
            <ButtonLink href="/verify" variant="secondary" onClick={() => setOpen(false)}>
              Verify
            </ButtonLink>
            <ButtonLink href="/app" onClick={() => setOpen(false)}>
              <Icon.Wallet className="size-4" /> Connect wallet
            </ButtonLink>
          </div>
        }
      >
        <nav aria-label="Mobile">
          <ul className="grid grid-cols-1 gap-0.5">
            {[...MARKETING_NAV, { href: "/pricing", label: "Pricing" }, { href: "/privacy", label: "Privacy" }].map((n) => (
              <li key={n.href}>
                <Link href={n.href} onClick={() => setOpen(false)} aria-current={pathname === n.href ? "page" : undefined} className="flex min-h-12 items-center rounded-md px-3 text-base hover:bg-surface-muted aria-[current=page]:font-semibold">
                  {n.label}
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-6 px-3 label-caps">Solutions</p>
          <ul className="mt-2 grid gap-0.5">
            {SOLUTIONS.map((s) => (
              <li key={s.href}>
                <Link href={s.href} onClick={() => setOpen(false)} className="flex min-h-12 items-center gap-3 rounded-md px-3 hover:bg-surface-muted">
                  <span className="text-brand-text">{s.icon}</span>
                  <span>{s.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </Dialog>
    </header>
  );
}
