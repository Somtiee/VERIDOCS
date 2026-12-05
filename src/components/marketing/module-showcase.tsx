"use client";

import Link from "next/link";
import { useState } from "react";
import { AnalyticsPreview } from "@/components/app/analytics";
import { IssueForm } from "@/components/app/issue-form";
import { Icon } from "@/components/ui/icons";
import { Tabs } from "@/components/ui/tabs";
import { FileFingerprint } from "@/components/verification/file-fingerprint";
import { PolicyCircuit } from "./policy-circuit";
import { PrivacyPassDemo } from "./privacy-pass-demo";

const MODULES = [
  { id: "issue", label: "Issuance", route: "/app/issue", blurb: "Schema-validated drafts with a live canonical fingerprint. Signing with a non-extractable P-256 key happens in the app.", icon: <Icon.Issue className="size-4" /> },
  { id: "verify", label: "Document verification", route: "/app/verify", blurb: "Fingerprint any file with SHA-256 in your browser and compare it to an expected value.", icon: <Icon.Verify className="size-4" /> },
  { id: "privacy", label: "PrivacyPass", route: "/app/privacy-pass", blurb: "Choose exactly which claims a verifier sees.", icon: <Icon.Privacy className="size-4" /> },
  { id: "policy", label: "PolicyEngine", route: "/app/policies/academic-qualification", blurb: "Policies drawn as gates and evaluated live.", icon: <Icon.Policy className="size-4" /> },
  { id: "analytics", label: "Analytics", route: "/app", blurb: "Illustration only: these charts use a synthetic series. The real dashboard counts the records stored in your browser.", icon: <Icon.Dashboard className="size-4" /> },
] as const;

/** The actual application components, framed as a product window. */
export function ModuleShowcase() {
  const [tab, setTab] = useState<string>("issue");
  return (
    <Tabs label="Product modules" tabs={MODULES.map((m) => ({ id: m.id, label: m.label, icon: m.icon }))} value={tab} onChange={setTab}>
      {(v) => {
        const m = MODULES.find((x) => x.id === v)!;
        return (
          <div className="overflow-hidden rounded-xl border border-border bg-surface shadow-lg">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface-muted/60 px-4 py-2.5">
              <div className="flex items-center gap-3">
                <span aria-hidden="true" className="flex gap-1.5">
                  <span className="size-2.5 rounded-full bg-border-strong" />
                  <span className="size-2.5 rounded-full bg-border-strong" />
                  <span className="size-2.5 rounded-full bg-border-strong" />
                </span>
                <span className="digest text-fg-muted">veridocs{m.route}</span>
              </div>
              <Link href={m.route} className="inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-brand-text hover:underline">
                Open in app <Icon.Arrow className="size-4" />
              </Link>
            </div>
            <div className="p-4 sm:p-6">
              <p className="mb-5 max-w-2xl text-sm text-fg-muted">{m.blurb}</p>
              {v === "issue" ? <IssueForm /> : null}
              {v === "verify" ? <div className="max-w-2xl"><FileFingerprint /></div> : null}
              {v === "privacy" ? <PrivacyPassDemo showExplainer={false} /> : null}
              {v === "policy" ? <PolicyCircuit /> : null}
              {v === "analytics" ? <AnalyticsPreview /> : null}
            </div>
          </div>
        );
      }}
    </Tabs>
  );
}
