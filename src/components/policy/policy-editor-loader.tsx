"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { takePolicyHandoff } from "@/client/handoff";
import { blankPolicy } from "@/domain/policy/edit";
import { parsePolicyObject } from "@/domain/policy/parser";
import type { Policy } from "@/domain/policy/schema";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { errMsg } from "@/components/local/use-local";
import { loadPolicy, uniquePolicyId } from "@/services/policies";
import { PolicyWorkbench, type WorkbenchSource } from "./policy-workbench";

/** Opens a saved policy (?id=), a blank one (?new=1) or an imported draft (?import=1). */
export function PolicyEditorLoader() {
  const params = useSearchParams();
  const id = params.get("id");
  const isNew = params.get("new") === "1";
  const isImport = params.get("import") === "1";
  const [state, setState] = useState<{ status: "loading" } | { status: "ready"; policy: Policy; source: WorkbenchSource } | { status: "missing" } | { status: "error"; message: string }>({ status: "loading" });

  useEffect(() => {
    let live = true;
    (async () => {
      if (isImport) {
        const h = takePolicyHandoff() as { kind?: string; policy?: unknown } | null;
        const r = h?.kind === "draft" ? parsePolicyObject(h.policy) : null;
        return r?.policy ? { status: "ready" as const, policy: r.policy, source: "new" as const } : { status: "missing" as const };
      }
      if (id) {
        const c = await loadPolicy(id);
        if (!c) return { status: "missing" as const };
        return { status: "ready" as const, policy: c.policy, source: c.source === "template" ? ("template" as const) : ("saved" as const) };
      }
      if (isNew) return { status: "ready" as const, policy: blankPolicy(await uniquePolicyId("untitled")), source: "new" as const };
      return { status: "missing" as const };
    })().then(
      (s) => live && setState(s),
      (e: unknown) => live && setState({ status: "error", message: errMsg(e) }),
    );
    return () => {
      live = false;
    };
  }, [id, isNew, isImport]);

  if (state.status === "loading") return <LoadingState label="Opening policy" />;
  if (state.status === "error") return <ErrorState title="Could not open the policy">{state.message}</ErrorState>;
  if (state.status === "missing")
    return (
      <EmptyState title="No policy to open" action={<ButtonLink href="/app/policies">Back to policies</ButtonLink>}>
        The policy was not found in this browser, or the import was already used. Start from a template or create a new policy.
      </EmptyState>
    );
  return <PolicyWorkbench key={state.policy.id} initial={state.policy} source={state.source} />;
}
