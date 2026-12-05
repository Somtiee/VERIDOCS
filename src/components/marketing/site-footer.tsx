import Link from "next/link";
import { BrandMark } from "@/components/brand/logo";
import { ButtonLink } from "@/components/ui/button";
import { Icon } from "@/components/ui/icons";

const COLUMNS = [
  {
    title: "Product",
    links: [
      { href: "/#product", label: "Modules" },
      { href: "/verify", label: "Verify a document" },
      { href: "/demo", label: "Guided demo" },
      { href: "/how-it-works", label: "How it works" },
      { href: "/pricing", label: "Pricing" },
    ],
  },
  {
    title: "Solutions",
    links: [
      { href: "/for-universities", label: "Universities" },
      { href: "/for-employers", label: "Employers" },
      { href: "/#solution-training", label: "Training institutions" },
      { href: "/#solution-associations", label: "Professional associations" },
      { href: "/for-developers", label: "Developers" },
    ],
  },
  {
    title: "Resources",
    links: [
      { href: "/docs", label: "Documentation" },
      { href: "/security", label: "Security model" },
      { href: "/privacy", label: "Privacy" },
      { href: "/app", label: "Open the app" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-border bg-surface">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col items-start justify-between gap-6 border-b border-border py-10 md:flex-row md:items-center">
          <p className="max-w-xl font-display text-2xl tracking-tight sm:text-3xl">
            Trust the proof, <span className="italic text-brand-text">not just the document.</span>
          </p>
          <ButtonLink href="/app" size="lg"><Icon.Wallet className="size-4" /> Connect wallet &amp; open the app</ButtonLink>
        </div>
        <div className="grid grid-cols-1 gap-10 py-12 sm:grid-cols-2 md:grid-cols-[1.4fr_repeat(3,1fr)]">
          <div className="max-w-sm">
            <div className="flex items-center gap-2.5">
              <BrandMark className="size-8" />
              <span className="font-display text-lg font-semibold tracking-[0.14em]">VERIDOCS</span>
            </div>
            <p className="mt-4 text-sm leading-relaxed text-fg-muted">
              An educational prototype. Every institution, person and credential shown is fictional. Nothing you add leaves your browser.
            </p>
          </div>
          {COLUMNS.map((c) => (
            <nav key={c.title} aria-label={c.title}>
              <h2 className="label-caps">{c.title}</h2>
              <ul className="mt-3 space-y-1">
                {c.links.map((l) => (
                  <li key={l.href}>
                    <Link href={l.href} className="inline-flex min-h-10 items-center text-sm text-fg hover:text-brand-text hover:underline">
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <div className="flex flex-col gap-2 border-t border-border py-6 text-xs text-fg-muted sm:flex-row sm:items-center sm:justify-between">
          <p>Educational software · not audited · no independent security certification. “Verified” is never a statement that a real-world claim is true.</p>
          <p className="shrink-0">Synthetic data · no accounts · no tracking</p>
        </div>
      </div>
    </footer>
  );
}
