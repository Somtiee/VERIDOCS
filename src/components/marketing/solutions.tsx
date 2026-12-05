"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/icons";
import { Tabs } from "@/components/ui/tabs";
import { VerificationStateBadge } from "@/components/verification-state-badge";

const IDS = ["universities", "employers", "training", "associations", "developers"] as const;
type Sol = (typeof IDS)[number];

const COPY: Record<Sol, { label: string; title: string; body: string; points: string[]; href: string; cta: string }> = {
  universities: {
    label: "Universities",
    title: "Registrars issue proofs, not PDFs.",
    body: "Sign degrees with keys generated on the registrar's device, correct mistakes with linked versions, and revoke through a signed status list.",
    points: ["Signed issuance", "Version history", "Revocation lists"],
    href: "/for-universities",
    cta: "For universities",
  },
  employers: {
    label: "Employers",
    title: "Verify a whole applicant batch, with evidence.",
    body: "Decide which issuers you trust, check every file in one pass, apply a hiring policy and keep a report of exactly what was checked.",
    points: ["Bulk verification", "Hiring policies", "Evidence reports"],
    href: "/for-employers",
    cta: "For employers",
  },
  training: {
    label: "Training institutions",
    title: "Course completions that travel with the learner.",
    body: "Issue small, specific micro-credentials for modules and workshops. Learners combine them in a wallet and share only what a role needs.",
    points: ["Micro-credentials", "Learner wallet", "Selective sharing"],
    href: "/app/issue",
    cta: "Preview issuance",
  },
  associations: {
    label: "Professional associations",
    title: "Memberships that expire, renew and say so.",
    body: "Give members credentials with a validity window. Lapsed memberships verify as Expired, not Invalid, and renewals create a new linked version.",
    points: ["Validity windows", "Renewal versions", "Clear expiry states"],
    href: "/app/credentials",
    cta: "See credential states",
  },
  developers: {
    label: "Developers",
    title: "Every byte is inspectable.",
    body: "Typed schemas aligned with W3C VC 2.0, RFC 8785 canonical JSON, native Web Crypto, a fixed state machine and a NAND compiler you can test.",
    points: ["Typed schemas", "Standard primitives", "Testable circuits"],
    href: "/for-developers",
    cta: "For developers",
  },
};

function Visual({ id }: { id: Sol }) {
  switch (id) {
    case "universities":
      return (
        <ol className="divide-y divide-border rounded-lg border border-border bg-surface-raised text-sm">
          {[
            ["v2", "BSc Applied Computing — Avery Quill", "VERIFIED"],
            ["v1", "BSc Applied Computing — Avery Quill", "REVOKED"],
            ["v1", "MSc Data Systems — Ilan Okafor", "VERIFIED"],
          ].map(([v, t, s]) => (
            <li key={t + v} className="flex items-center gap-3 px-4 py-3">
              <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-border-strong text-xs font-semibold">{v}</span>
              <span className="min-w-0 flex-1 truncate">{t}</span>
              <VerificationStateBadge state={s as "VERIFIED" | "REVOKED"} size="sm" simulated />
            </li>
          ))}
        </ol>
      );
    case "employers":
      return (
        <div className="rounded-lg border border-border bg-surface-raised p-4">
          <div className="flex items-baseline justify-between">
            <p className="font-medium">Applicant batch · 6 files</p>
            <p className="text-xs text-fg-muted">demo</p>
          </div>
          <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-surface-muted" aria-hidden="true">
            <span className="w-1/2 bg-state-verified" />
            <span className="w-1/6 bg-state-invalid" />
            <span className="w-1/6 bg-state-expired" />
            <span className="w-1/6 bg-state-unknown" />
          </div>
          <ul className="mt-3 grid grid-cols-2 gap-2">
            {(["VERIFIED", "INVALID", "EXPIRED", "UNKNOWN"] as const).map((s) => (
              <li key={s}>
                <VerificationStateBadge state={s} size="sm" />
              </li>
            ))}
          </ul>
        </div>
      );
    case "training":
      return (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {["Applied Cryptography", "Secure Web Basics", "Data Ethics Workshop", "Typography I"].map((t, i) => (
            <li key={t} className="rounded-lg border border-border bg-surface-raised p-4">
              <span className={`inline-flex size-9 items-center justify-center rounded-md ${i % 2 ? "bg-gold-soft text-gold-text" : "bg-brand-soft text-brand-text"}`}>
                <Icon.Book className="size-5" />
              </span>
              <p className="mt-3 text-sm font-medium">{t}</p>
              <p className="text-xs text-fg-muted">Micro-credential · synthetic</p>
            </li>
          ))}
        </ul>
      );
    case "associations":
      return (
        <div className="rounded-lg border border-border bg-surface-raised p-5">
          <p className="font-medium">Membership timeline · demo member</p>
          <ol className="mt-4 space-y-3 border-l-2 border-border pl-5 text-sm">
            {[
              ["2024", "Membership issued", "VERIFIED"],
              ["2025", "Lapsed: validUntil passed", "EXPIRED"],
              ["2026", "Renewed as version 2", "VERIFIED"],
            ].map(([y, t, s]) => (
              <li key={y} className="relative">
                <span aria-hidden="true" className="absolute -left-[1.6rem] top-1.5 size-2.5 rounded-full bg-gold" />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <span className="font-semibold tabular-nums">{y}</span> · {t}
                  </span>
                  <VerificationStateBadge state={s as "VERIFIED" | "EXPIRED"} size="sm" simulated />
                </div>
              </li>
            ))}
          </ol>
        </div>
      );
    case "developers":
      return (
        <pre tabIndex={0} role="region" aria-label="Code example" className="relative overflow-x-auto rounded-lg bg-band p-4 digest leading-relaxed text-band-fg">
          {`import { canonicalize } from "@/lib/crypto/canonical";
import { sha256Hex } from "@/lib/crypto/digest";
import { resolveOverallState } from "@/domain/verification/status";

const digest = await sha256Hex(canonicalize(credential));
const state = resolveOverallState(layerResults);
// → "VERIFIED" | "INVALID" | "UNKNOWN" | "EXPIRED"
//   | "REVOKED" | "UNTRUSTED_ISSUER" | "INDETERMINATE"`}
        </pre>
      );
  }
}

export function Solutions() {
  const [active, setActive] = useState<Sol>("universities");
  useEffect(() => {
    const sync = () => {
      const m = location.hash.match(/^#solution-(\w+)/);
      if (m && (IDS as readonly string[]).includes(m[1])) setActive(m[1] as Sol);
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  return (
    <div id="solutions">
      {IDS.map((id) => (
        <span key={id} id={`solution-${id}`} className="block scroll-mt-24" aria-hidden="true" />
      ))}
      <Tabs label="Solutions" tabs={IDS.map((id) => ({ id, label: COPY[id].label }))} value={active} onChange={(v) => setActive(v as Sol)}>
        {(v) => {
          const c = COPY[v as Sol];
          return (
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1fr_1.1fr] lg:items-center">
              <div>
                <h3 className="display-md">{c.title}</h3>
                <p className="mt-3 leading-relaxed text-fg-muted">{c.body}</p>
                <ul className="mt-5 flex flex-wrap gap-2">
                  {c.points.map((p) => (
                    <li key={p} className="rounded-md border border-border bg-surface px-2.5 py-1 text-xs font-medium">
                      {p}
                    </li>
                  ))}
                </ul>
                <Link href={c.href} className="mt-6 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-brand-text hover:underline">
                  {c.cta} <Icon.Arrow className="size-4" />
                </Link>
              </div>
              <Visual id={v as Sol} />
            </div>
          );
        }}
      </Tabs>
    </div>
  );
}
