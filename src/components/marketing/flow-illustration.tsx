import { Icon } from "@/components/ui/icons";

const STEPS = [
  { key: "issuer", title: "Issuer", body: "Signs a credential with a key generated on its own device.", icon: Icon.Building },
  { key: "credential", title: "Credential", body: "Canonical JSON, fingerprinted with SHA-256 and sealed by a signature.", icon: Icon.Credential },
  { key: "holder", title: "Holder", body: "Keeps it locally and chooses which claims to disclose.", icon: Icon.Wallet },
  { key: "verifier", title: "Verifier", body: "Checks six layers against their own trusted directory.", icon: Icon.Verify },
  { key: "evidence", title: "Evidence", body: "A report of every check, input fingerprint and time.", icon: Icon.Report },
];

/**
 * Issuer → Credential → Holder → Verifier → Evidence. The connector carries a
 * slow travelling dash (meaningful: data moves left to right); static under
 * reduced motion. Horizontal from lg, vertical timeline below.
 */
export function FlowIllustration() {
  return (
    <div className="relative">
      <svg aria-hidden="true" className="absolute left-[1.6rem] top-8 bottom-8 w-1 lg:hidden" preserveAspectRatio="none" viewBox="0 0 2 100">
        <line x1="1" y1="0" x2="1" y2="100" stroke="var(--border-strong)" strokeWidth="2" strokeDasharray="4 4" style={{ animation: "flow-dash 1.6s linear infinite" }} vectorEffect="non-scaling-stroke" />
      </svg>
      <svg aria-hidden="true" className="absolute inset-x-[10%] top-[1.6rem] hidden h-1 lg:block" preserveAspectRatio="none" viewBox="0 0 100 2">
        <line x1="0" y1="1" x2="100" y2="1" stroke="var(--brand)" strokeOpacity="0.55" strokeWidth="2" strokeDasharray="6 6" style={{ animation: "flow-dash 1.6s linear infinite" }} vectorEffect="non-scaling-stroke" />
      </svg>
      <ol className="relative grid gap-6 lg:grid-cols-5 lg:gap-4">
        {STEPS.map((s, i) => (
          <li key={s.key} className="flex gap-4 lg:flex-col lg:items-center lg:text-center">
            <span
              className={`relative z-10 inline-flex size-13 shrink-0 items-center justify-center rounded-full border-2 bg-surface-raised shadow-sm ${
                i === 4 ? "border-gold text-gold-text" : i === 0 ? "border-brand text-brand-text" : "border-border-strong text-fg"
              }`}
            >
              <s.icon className="size-6" />
            </span>
            <div className="pt-1 lg:max-w-[13rem]">
              <p className="label-caps">Step {i + 1}</p>
              <h3 className="mt-1 font-display text-xl font-medium">{s.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-fg-muted">{s.body}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
