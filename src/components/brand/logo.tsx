import Link from "next/link";

/** Original VERIDOCS mark: folded document, check stroke, gold seal. Theme-aware via CSS vars. */
export function BrandMark({ className = "size-8", title }: { className?: string; title?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} role={title ? "img" : undefined} aria-hidden={title ? undefined : true}>
      {title ? <title>{title}</title> : null}
      <path d="M10 4h14.5L33 12.5V34a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" fill="var(--logo-doc)" />
      <path d="M24.5 4v6.5A2 2 0 0 0 26.5 12.5H33z" fill="var(--logo-fold)" />
      <path
        d="M13 21l5 5 9-10"
        fill="none"
        stroke="var(--logo-check)"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="31" cy="32" r="5.5" fill="var(--gold)" stroke="var(--bg)" strokeWidth="2" />
    </svg>
  );
}

export function Logo({ href = "/", compact = false }: { href?: string; compact?: boolean }) {
  return (
    <Link href={href} className="inline-flex items-center gap-2.5 rounded-md" aria-label="VERIDOCS home">
      <BrandMark className="size-8 shrink-0" />
      {!compact && (
        <span className="font-display text-[1.2rem] font-semibold tracking-[0.14em] text-fg">VERIDOCS</span>
      )}
    </Link>
  );
}
