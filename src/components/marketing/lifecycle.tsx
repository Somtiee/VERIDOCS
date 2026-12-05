import { Icon } from "@/components/ui/icons";

const STEPS = [
  { n: "01", title: "Issue", body: "A registrar signs a credential with a key held on their device.", icon: Icon.Issue },
  { n: "02", title: "Hold", body: "The learner keeps it in a local wallet. No central database.", icon: Icon.Wallet },
  { n: "03", title: "Share", body: "PrivacyPass reveals only the claims a verifier needs.", icon: Icon.Privacy },
  { n: "04", title: "Verify", body: "Six independent checks produce one of seven honest states.", icon: Icon.Verify },
  { n: "05", title: "Renew or revoke", body: "Re-issue creates a new version; revocation updates a status list.", icon: Icon.Clock },
];

/** Credential lifecycle illustration. Horizontal on large screens, vertical timeline below. */
export function Lifecycle() {
  return (
    <ol className="relative grid gap-4 lg:grid-cols-5 lg:gap-0">
      <span aria-hidden="true" className="absolute left-[1.35rem] top-6 bottom-6 w-px bg-border-strong lg:left-6 lg:right-6 lg:top-[1.35rem] lg:bottom-auto lg:h-px lg:w-auto" />
      {STEPS.map((s, i) => (
        <li key={s.n} className="relative flex gap-4 lg:flex-col lg:gap-5 lg:pr-6">
          <span
            className={`relative z-10 inline-flex size-11 shrink-0 items-center justify-center rounded-full border-2 ${
              i === 3 ? "border-brand bg-brand text-brand-fg" : "border-border-strong bg-surface text-fg"
            }`}
          >
            <s.icon className="size-5" />
          </span>
          <div className="pb-2">
            <p className="font-mono text-[0.7rem] tracking-wider text-gold-text">{s.n}</p>
            <h3 className="mt-1 font-display text-xl font-semibold">{s.title}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-fg-muted">{s.body}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
