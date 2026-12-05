import { BrandMark } from "@/components/brand/logo";
import type { UnsignedCredential } from "@/domain/credential/schema";

function fmt(iso: string) {
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

function Mark({ on, children }: { on: boolean; children: React.ReactNode }) {
  return on ? (
    <mark className="rounded-sm bg-state-invalid/12 px-1 text-state-invalid underline decoration-state-invalid decoration-wavy decoration-1 underline-offset-4">
      {children}
      <span className="ml-1 align-middle text-[0.6rem] font-semibold uppercase tracking-wider">changed</span>
    </mark>
  ) : (
    <>{children}</>
  );
}

/** Synthetic certificate rendering of a credential. Changed fields are highlighted, never silently shown. */
export function Certificate({
  credential,
  changedFields = [],
  compact = false,
  className = "",
}: {
  credential: UnsignedCredential;
  changedFields?: string[];
  compact?: boolean;
  className?: string;
}) {
  const a = credential.credentialSubject.achievement;
  return (
    <article
      aria-label={`Synthetic certificate: ${a.title}, awarded to ${credential.credentialSubject.name}`}
      className={`relative overflow-hidden rounded-lg border border-border bg-[color-mix(in_oklab,var(--surface-raised)_92%,var(--gold-soft))] text-fg shadow-md ${className}`}
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-2 rounded-md border border-gold/50" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-3 rounded border border-gold/25" />
      <div aria-hidden="true" className="pointer-events-none absolute -right-8 top-6 rotate-45 bg-gold-soft px-10 py-1 text-[0.6rem] font-semibold uppercase tracking-[0.2em] text-gold-text">
        Synthetic
      </div>
      <div className={`relative flex flex-col items-center text-center ${compact ? "px-6 py-7" : "px-6 py-9 sm:px-10 sm:py-12"}`}>
        <BrandMark className="size-7 opacity-90" />
        <p className="mt-3 label-caps">{credential.issuer.name}</p>
        <p className={`mt-5 text-fg-muted ${compact ? "text-xs" : "text-sm"}`}>This certifies that</p>
        <p className={`mt-1 font-display font-medium tracking-tight ${compact ? "text-2xl" : "text-3xl sm:text-4xl"}`}>
          <Mark on={changedFields.includes("credentialSubject.name")}>{credential.credentialSubject.name}</Mark>
        </p>
        <p className={`mt-3 text-fg-muted ${compact ? "text-xs" : "text-sm"}`}>has been awarded the</p>
        <p className={`mt-1 font-display italic ${compact ? "text-lg" : "text-xl sm:text-2xl"}`}>
          <Mark on={changedFields.includes("credentialSubject.achievement.title")}>{a.title}</Mark>
        </p>
        {a.grade ? (
          <p className={`mt-2 ${compact ? "text-sm" : "text-base"}`}>
            with <Mark on={changedFields.includes("credentialSubject.achievement.grade")}>{a.grade}</Mark>
          </p>
        ) : null}
        <div className={`mt-6 grid w-full max-w-sm grid-cols-2 gap-4 border-t border-border pt-4 text-left ${compact ? "text-[0.7rem]" : "text-xs"}`}>
          <div>
            <p className="label-caps">Awarded</p>
            <p className="mt-0.5">
              <Mark on={changedFields.includes("credentialSubject.achievement.awardedOn")}>{fmt(a.awardedOn)}</Mark>
            </p>
          </div>
          <div className="text-right">
            <p className="label-caps">Valid until</p>
            <p className="mt-0.5">{credential.validUntil ? fmt(credential.validUntil) : "No expiry"}</p>
          </div>
        </div>
        <p className="mt-4 digest text-fg-subtle">{credential.id}</p>
      </div>
    </article>
  );
}
