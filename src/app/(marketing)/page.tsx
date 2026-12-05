import Link from "next/link";
import { ButtonLink } from "@/components/ui/button";
import { Container } from "@/components/ui/layout";
import { Icon } from "@/components/ui/icons";
import { FlowIllustration } from "@/components/marketing/flow-illustration";
import { HeroPreview } from "@/components/marketing/hero-preview";
import { ModuleShowcase } from "@/components/marketing/module-showcase";
import { PolicyPipeline } from "@/components/marketing/policy-pipeline";
import { PrivacyPassDemo } from "@/components/marketing/privacy-pass-demo";
import { Solutions } from "@/components/marketing/solutions";
import { STATE_PRESENTATION, VerificationStateBadge } from "@/components/verification-state-badge";
import { VerificationWorkspace } from "@/components/verification/verification-workspace";
import { VERIFICATION_STATES } from "@/domain/verification/status";

function Head({ n, eyebrow, title, id, children }: { n: string; eyebrow: string; title: React.ReactNode; id: string; children?: React.ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:items-end lg:gap-12">
      <div>
        <p className="eyebrow">
          <span className="tabular-nums">{n}</span> — {eyebrow}
        </p>
        <h2 id={id} className="mt-3 display-lg">
          {title}
        </h2>
      </div>
      {children ? <p className="text-lg leading-relaxed text-fg-muted">{children}</p> : null}
    </div>
  );
}

const SECURITY = [
  { t: "Digital signatures", p: "ECDSA P-256 over canonical JSON shows exactly which key signed exactly these bytes.", n: "It does not show the key belongs to a real institution. That is your trust decision." },
  { t: "Document fingerprints", p: "SHA-256 shows a file is byte-for-byte identical to the one fingerprinted.", n: "It does not show who made the file or that its content is true." },
  { t: "Selective disclosure", p: "Revealed claims are covered by the issuer's signature; hidden ones stay sealed.", n: "It is not anonymous and not a zero-knowledge proof." },
  { t: "Local data handling", p: "Credentials, keys and files stay in this browser. There is no server-side database.", n: "Anyone using the same browser profile can see the data. Erase it on shared devices." },
  { t: "Verification evidence", p: "Reports list every layer, input fingerprint, time and app version, so results can be recomputed.", n: "A report is a record of checks, not a certificate of authenticity." },
  { t: "Prototype limitations", p: "Standard primitives only, a published threat model, synthetic data throughout.", n: "VERIDOCS is educational, unaudited and holds no independent security certification." },
];

const FAQ = [
  ["Is VERIDOCS a real credentialing service?", "No. It is an educational prototype. Every institution, person and credential is fictional, and it must not be used for real credentials."],
  ["What does “Verified” mean here?", "That the credential is well-formed and unaltered, signed by a key in your trusted directory, in date and not known to be revoked. It never means the real-world claims are true."],
  ["Which parts are simulated?", "Signing, verification, trust decisions, revocation, PrivacyPass, policy circuits and reports all run for real in your browser. Only the clearly labelled “teaching scenarios” assign outcomes to illustrate each state, and all data is synthetic."],
  ["Is my data uploaded anywhere?", "No. Files are hashed locally and discarded. Preferences live in your browser's storage, and you can erase them in Settings."],
  ["Does it use a blockchain?", "Yes, for policy circuits only. Policies compile to TapeOut TAP-02 NAND netlists that you can tape out to a processor on X Layer with your own wallet and evaluate with the on-chain evaluator. Credentials, documents and keys never go on chain; they stay in your browser."],
  ["Does it cost anything?", "Using VERIDOCS is free: no tiers, accounts or paid services. On-chain actions (taping out a circuit, getting transistors, creating a processor) cost a small amount of OKB or BEM, paid by your own wallet. The app always shows the cost before you sign."],
  ["Why do I need a wallet?", "The app runs its policy circuits on TapeOut on X Layer, so your wallet identifies you and signs the on-chain actions you approve. Verifying a credential at /verify and reading the docs need no wallet."],
];

const START_STEPS = [
  ["Connect your wallet", "Use OKX Wallet, MetaMask or any browser wallet. VERIDOCS asks it to switch to X Layer (chain 196). Your keys never leave the wallet."],
  ["Issue and verify credentials", "Create a fictional institution, issue signed credentials and verify them with seven honest states. All of this stays in your browser."],
  ["Compile a policy", "Pick a policy template (for example, an academic qualification) and open it in the Circuit explorer: it becomes a TapeOut NAND circuit."],
  ["Tape out and evaluate on X Layer", "Tape the circuit out to a TapeOut processor (your wallet confirms the fee), then evaluate it on chain and compare with the local result."],
] as const;

export default function Home() {
  return (
    <>
      {/* 02 HERO */}
      <section aria-labelledby="hero-title" className="rails relative overflow-hidden border-b border-border">
        <div aria-hidden="true" className="ledger pointer-events-none absolute inset-0 opacity-40 [mask-image:linear-gradient(to_bottom,black,transparent_80%)]" />
        <Container className="relative grid items-center gap-12 pb-16 pt-12 sm:pt-16 lg:grid-cols-[1fr_1.05fr] lg:gap-10 lg:pb-24 lg:pt-20">
          <div>
            <p className="eyebrow">Credential verification · policy circuits on TapeOut · X Layer</p>
            <h1 id="hero-title" className="mt-5 display-xl">
              Credentials with <span className="italic text-brand-text">proof you can check.</span>
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-fg-muted sm:text-xl">
              Issue with confidence. Verify with evidence. Share with privacy.
            </p>
            <p className="mt-3 max-w-xl text-sm text-fg-muted">
              Issue and verify signed credentials in your browser, then prove your acceptance policies on chain: VERIDOCS compiles them to TapeOut circuits on X Layer that anyone can evaluate. Synthetic data throughout.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <ButtonLink href="/app" size="lg">
                <Icon.Wallet className="size-4" /> Connect wallet &amp; open app <Icon.Arrow className="size-4" />
              </ButtonLink>
              <ButtonLink href="#verify-experience" size="lg" variant="secondary">
                Try a verification
              </ButtonLink>
            </div>
            <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-fg-muted">
              <li className="flex items-center gap-1.5"><Icon.Check className="size-4 text-brand-text" /> Sign in with your wallet</li>
              <li className="flex items-center gap-1.5"><Icon.Check className="size-4 text-brand-text" /> Policy circuits on X Layer</li>
              <li className="flex items-center gap-1.5"><Icon.Check className="size-4 text-brand-text" /> Credentials stay in your browser</li>
            </ul>
            <p className="mt-4 text-sm text-fg-muted">
              New here? Take the <Link href="/demo" className="font-medium text-brand-text underline underline-offset-4">5-minute guided tour</Link> first: no wallet needed.
            </p>
          </div>
          <HeroPreview />
        </Container>
      </section>

      {/* GET STARTED */}
      <section id="get-started" aria-labelledby="start-title" className="rails scroll-mt-16 border-b border-border py-16 sm:py-20">
        <Container>
          <p className="eyebrow">Get started</p>
          <h2 id="start-title" className="mt-3 display-md">Four steps from wallet to on-chain policy.</h2>
          <ol className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {START_STEPS.map(([title, body], i) => (
              <li key={title} className="rounded-lg border border-border bg-surface-raised p-5 shadow-sm">
                <span className="label-caps text-brand-text">Step {i + 1}</span>
                <h3 className="mt-2 font-medium">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-fg-muted">{body}</p>
              </li>
            ))}
          </ol>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <ButtonLink href="/app" size="lg">
              <Icon.Wallet className="size-4" /> Connect wallet
            </ButtonLink>
            <ButtonLink href="/docs" size="lg" variant="secondary">
              Read the docs
            </ButtonLink>
          </div>
        </Container>
      </section>

      {/* 03 INTERACTIVE VERIFICATION */}
      <section id="verify-experience" aria-labelledby="verify-title" className="rails scroll-mt-16 py-20 sm:py-24">
        <Container>
          <Head n="01" eyebrow="Verify" id="verify-title" title="Five documents. Five honest answers.">
            Valid, modified, revoked, unknown issuer, expired. Pick one, inspect each check, and download the evidence. No registration.
          </Head>
          <div className="mt-10">
            <VerificationWorkspace mode="landing" allowEdit />
          </div>
        </Container>
      </section>

      {/* 04 MODULE SHOWCASE */}
      <section id="product" aria-labelledby="product-title" className="rails scroll-mt-16 border-y border-border bg-surface-muted/40 py-20 sm:py-24">
        <Container>
          <Head n="02" eyebrow="Product" id="product-title" title="The real application, not a mock-up.">
            Each tab runs the same component you will find in the app.
          </Head>
          <div className="mt-10">
            <ModuleShowcase />
          </div>
        </Container>
      </section>

      {/* 05 HOW IT WORKS */}
      <section aria-labelledby="flow-title" className="rails py-20 sm:py-24">
        <Container>
          <Head n="03" eyebrow="How it works" id="flow-title" title="From issuer to evidence, every step accountable.">
            Five roles, one chain of proof. Nothing in it depends on a central database.
          </Head>
          <div className="mt-14">
            <FlowIllustration />
          </div>
        </Container>
      </section>

      {/* 06 PRIVACYPASS */}
      <section aria-labelledby="privacy-title" className="rails border-y border-border bg-surface-muted/40 py-20 sm:py-24">
        <Container>
          <Head n="04" eyebrow="PrivacyPass" id="privacy-title" title={<>Share the degree, <span className="italic">not the transcript.</span></>}>
            Choose what to reveal. Everything else stays sealed, and you can see exactly what the verifier receives.
          </Head>
          <div className="mt-10">
            <PrivacyPassDemo />
          </div>
        </Container>
      </section>

      {/* 07 POLICYENGINE */}
      <section aria-labelledby="policy-title" className="rails py-20 sm:py-24">
        <Container>
          <Head n="05" eyebrow="PolicyEngine" id="policy-title" title="Your rules become logic you can inspect.">
            Conditions become a Boolean expression, then a NAND circuit, compiled live and checked against the evaluator.
          </Head>
          <div className="mt-10">
            <PolicyPipeline />
          </div>
        </Container>
      </section>

      {/* 08 SOLUTIONS */}
      <section aria-labelledby="solutions-title" className="rails border-t border-border py-20 sm:py-24">
        <Container>
          <Head n="06" eyebrow="Solutions" id="solutions-title" title="Built for everyone in the chain." />
          <div className="mt-10">
            <Solutions />
          </div>
        </Container>
      </section>

      {/* 09 SECURITY */}
      <section aria-labelledby="security-title" className="bg-band py-20 text-band-fg sm:py-24">
        <Container>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:items-end lg:gap-12">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-gold">07 — Security & transparency</p>
              <h2 id="security-title" className="mt-3 display-lg">
                A green tick should mean something precise.
              </h2>
            </div>
            <p className="text-lg leading-relaxed text-band-muted">For every mechanism, what it proves and what it does not.</p>
          </div>
          <ul className="mt-12 grid gap-px overflow-hidden rounded-xl border border-white/10 bg-white/10 md:grid-cols-2 lg:grid-cols-3">
            {SECURITY.map((s) => (
              <li key={s.t} className="bg-band p-6">
                <h3 className="font-display text-xl font-medium">{s.t}</h3>
                <p className="mt-3 flex gap-2 text-sm leading-relaxed">
                  <Icon.Check className="mt-0.5 size-4 shrink-0 text-[#5fd3c4]" />
                  <span>{s.p}</span>
                </p>
                <p className="mt-2 flex gap-2 text-sm leading-relaxed text-band-muted">
                  <Icon.Alert className="mt-0.5 size-4 shrink-0 text-gold" />
                  <span>{s.n}</span>
                </p>
              </li>
            ))}
          </ul>
          <div className="mt-12">
            <h3 className="text-[0.6875rem] font-semibold uppercase tracking-[0.1em] text-band-muted">The seven verification states</h3>
            <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {VERIFICATION_STATES.map((s) => (
                <li key={s} className="rounded-lg bg-surface p-4 text-fg">
                  <VerificationStateBadge state={s} />
                  <p className="mt-2 text-sm text-fg-muted">{STATE_PRESENTATION[s].summary}</p>
                </li>
              ))}
            </ul>
          </div>
        </Container>
      </section>

      {/* 10 FAQ + CTA */}
      <section aria-labelledby="faq-title" className="rails py-20 sm:py-24">
        <Container className="grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <div>
            <p className="eyebrow">08 — Questions</p>
            <h2 id="faq-title" className="mt-3 display-lg">Frequently asked.</h2>
            <p className="mt-4 text-fg-muted">
              Still curious? Read the <Link href="/docs" className="font-medium text-brand-text underline-offset-4 hover:underline">documentation</Link> or the{" "}
              <Link href="/security" className="font-medium text-brand-text underline-offset-4 hover:underline">security model</Link>.
            </p>
          </div>
          <div className="divide-y divide-border border-y border-border">
            {FAQ.map(([q, a]) => (
              <details key={q} className="group py-2">
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 text-base font-medium">
                  {q}
                  <span aria-hidden="true" className="inline-flex size-7 shrink-0 items-center justify-center rounded-full border border-border text-fg-muted transition-transform group-open:rotate-45">
                    +
                  </span>
                </summary>
                <p className="pb-3 pr-10 leading-relaxed text-fg-muted">{a}</p>
              </details>
            ))}
          </div>
        </Container>
        <Container className="mt-20">
          <div className="relative overflow-hidden rounded-lg border border-border bg-surface px-6 py-14 text-center shadow-md sm:px-12">
            <div aria-hidden="true" className="ledger pointer-events-none absolute inset-0 opacity-40" />
            <div className="relative">
              <h2 className="mx-auto max-w-2xl display-lg">Issue, tamper, revoke and verify, on fictional data.</h2>
              <p className="mx-auto mt-4 max-w-xl text-fg-muted">A guided walkthrough of a credential&apos;s whole life, and how each verification state is reached.</p>
              <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
                <ButtonLink href="/demo" size="lg">Start the demo</ButtonLink>
                <ButtonLink href="/app" size="lg" variant="secondary">Open the app</ButtonLink>
              </div>
            </div>
          </div>
        </Container>
      </section>
    </>
  );
}
