"use client";

import { FILE_LIMITS, readFileText } from "@/client/read-file";
import { useActiveOrg } from "@/client/active-org";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { stashPolicyHandoff } from "@/client/handoff";
import { CONDITION_META } from "@/domain/policy/conditions";
import { compilePolicy } from "@/domain/policy/engine";
import { parsePolicyText, type PolicyIssue } from "@/domain/policy/parser";
import type { Policy } from "@/domain/policy/schema";
import { POLICY_TEMPLATES } from "@/domain/policy/templates";
import { Button, ButtonLink } from "@/components/ui/button";
import { Icon } from "@/components/ui/icons";
import { formatDate } from "@/components/ui/layout";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { useLocal } from "@/components/local/use-local";
import { listPolicyChoices } from "@/services/policies";
import { IssueList } from "./policy-shared";

function PolicyCard({ policy, href, meta }: { policy: Policy; href: string; meta: string }) {
  const c = compilePolicy(policy);
  const kinds = [...new Set(policy.nodes.flatMap((n) => (n.kind === "condition" ? [CONDITION_META[n.condition.type].short] : [])))];
  return (
    <Link href={href} className="flex h-full flex-col rounded-lg border border-border bg-surface-raised p-5 transition-colors hover:border-brand/50">
      <h3 className="font-display text-lg font-semibold">{policy.name}</h3>
      <p className="mt-1 line-clamp-3 text-sm text-fg-muted">{policy.description || "No description."}</p>
      <ul className="mt-4 flex flex-wrap gap-1.5">
        {kinds.map((k) => (
          <li key={k} className="rounded-full bg-surface-muted px-2.5 py-0.5 text-xs">
            {k}
          </li>
        ))}
      </ul>
      <p className="mt-auto pt-4 font-mono text-xs text-fg-muted">
        {c.ok ? `${c.stats.conditions} inputs · ${c.stats.nandGates} NAND gates · depth ${c.stats.nandDepth}` : `${c.issues.length} problem(s) to fix`} · {meta}
      </p>
    </Link>
  );
}

export function PolicyLibrary() {
  const orgId = useActiveOrg();
  const router = useRouter();
  const toast = useToast();
  const { data, loading, error, refresh } = useLocal(() => listPolicyChoices({ orgId }), [orgId]);
  const [issues, setIssues] = useState<PolicyIssue[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const saved = data?.items.filter((c) => c.source === "saved") ?? [];

  async function importFile(f: File) {
    let text: string;
    try {
      text = await readFileText(f, FILE_LIMITS.policy);
    } catch (err) {
      return toast(err instanceof Error ? err.message : "Could not read the file", "error");
    }
    const r = parsePolicyText(text);
    if (!r.policy) {
      setIssues(r.issues);
      return toast("That file is not a valid veridocs-policy/1 document.", "error");
    }
    setIssues([]);
    stashPolicyHandoff({ kind: "draft", policy: r.policy });
    router.push("/app/policies/editor?import=1");
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap gap-2">
        <ButtonLink href="/app/policies/editor?new=1">
          <Icon.Issue className="size-4" /> New policy
        </ButtonLink>
        <Button variant="secondary" onClick={() => fileRef.current?.click()}>
          <Icon.Upload className="size-4" /> Import policy JSON
        </Button>
        <input ref={fileRef} type="file" accept="application/json,.json" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void importFile(f); }} />
        <ButtonLink href="/app/policies/demo" variant="secondary">
          <Icon.Book className="size-4" /> Guided demo
        </ButtonLink>
        <ButtonLink href="/app/circuits" variant="ghost">
          <Icon.Circuit className="size-4" /> Circuit explorer
        </ButtonLink>
      </div>
      <IssueList issues={issues} />

      <section aria-labelledby="tpl-title">
        <h2 id="tpl-title" className="font-display text-xl font-medium">
          Templates
        </h2>
        <p className="mt-1 text-sm text-fg-muted">Read-only starting points for fictional verifier scenarios. Open one to simulate it or save an editable copy.</p>
        <ul className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {POLICY_TEMPLATES.map((t) => (
            <li key={t.id}>
              <PolicyCard policy={t} href={`/app/policies/${t.id}`} meta="template" />
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="saved-title" aria-busy={loading}>
        <h2 id="saved-title" className="font-display text-xl font-medium">
          Your policies
        </h2>
        <p className="mt-1 text-sm text-fg-muted">Stored only in this browser (IndexedDB).</p>
        <div className="mt-4">
          {loading ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              <Skeleton className="h-40" />
              <Skeleton className="h-40" />
            </div>
          ) : error ? (
            <ErrorState title="Could not read saved policies" action={<Button variant="secondary" onClick={refresh}>Try again</Button>}>
              {error}
            </ErrorState>
          ) : saved.length === 0 ? (
            <EmptyState title="No saved policies yet" icon={<Icon.Policy className="size-6" />} action={<ButtonLink href="/app/policies/editor?new=1">Create a policy</ButtonLink>}>
              Open a template and choose “Save a copy”, start from a blank policy, or import a policy file.
            </EmptyState>
          ) : (
            <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3" data-testid="saved-policies">
              {saved.map((s) => (
                <li key={s.id}>
                  <PolicyCard policy={s.policy} href={`/app/policies/editor?id=${encodeURIComponent(s.id)}`} meta={`saved ${s.updatedAt ? formatDate(s.updatedAt) : ""}`} />
                </li>
              ))}
            </ul>
          )}
          {data && data.corrupted > 0 ? <p className="mt-3 text-sm text-state-invalid">{data.corrupted} stored polic{data.corrupted === 1 ? "y" : "ies"} failed validation and {data.corrupted === 1 ? "was" : "were"} ignored.</p> : null}
        </div>
      </section>
    </div>
  );
}
