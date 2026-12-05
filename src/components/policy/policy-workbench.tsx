"use client";

import { FILE_LIMITS, readFileText } from "@/client/read-file";
import { readActiveOrg } from "@/client/active-org";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { stashPolicyHandoff } from "@/client/handoff";
import { CONDITION_META, CONDITION_TYPES, type ConditionType } from "@/domain/policy/conditions";
import { addCondition, addGate } from "@/domain/policy/edit";
import { compilePolicy, evaluateCompiled, varName } from "@/domain/policy/engine";
import { manualEvidence } from "@/domain/policy/evidence";
import type { Tri } from "@/domain/policy/logic";
import { parsePolicyText, type PolicyIssue } from "@/domain/policy/parser";
import { GATE_OPS, type GateOp, type Policy, PolicySchema } from "@/domain/policy/schema";
import { POLICY_TEMPLATES } from "@/domain/policy/templates";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Icon } from "@/components/ui/icons";
import { LiveBadge } from "@/components/ui/preview";
import { Tabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { downloadBytes, errMsg } from "@/components/local/use-local";
import { policyFilename, policyIdTaken, removePolicy, savePolicy, uniquePolicyId } from "@/services/policies";
import { NodeEditor, nodeLabel } from "./node-editor";
import { DND_MIME, type PaletteItem } from "./palette";
import { CircuitFacts, CircuitHonestyNote, ExplanationList, ExpressionBlock, IssueList, PolicyOutcomeBadge, TriPicker, TruthTable } from "./policy-shared";

const PolicyCanvas = dynamic(() => import("./policy-canvas"), {
  ssr: false,
  loading: () => (
    <div role="status" className="skeleton h-[30rem] rounded-lg">
      <span className="sr-only">Loading circuit canvas…</span>
    </div>
  ),
});

function subscribeSmall(cb: () => void) {
  const mq = window.matchMedia("(max-width: 767px)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

export type WorkbenchSource = "template" | "saved" | "new";

export function PolicyWorkbench({ initial, source }: { initial: Policy; source: WorkbenchSource }) {
  const router = useRouter();
  const toast = useToast();
  const [policy, setPolicy] = useState<Policy>(initial);
  const [origin, setOrigin] = useState<WorkbenchSource>(source);
  const [dirty, setDirty] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [values, setValues] = useState<Record<string, Tri>>({});
  const small = useSyncExternalStore(subscribeSmall, () => window.matchMedia("(max-width: 767px)").matches, () => false);
  const [chosenTab, setTab] = useState<string | null>(null);
  const tab = chosenTab ?? (small ? "structured" : "canvas");
  const [lower, setLower] = useState("explain");
  const [full, setFull] = useState(false);
  const [importIssues, setImportIssues] = useState<PolicyIssue[]>([]);
  const [announce, setAnnounce] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<{ kind: "delete" } | { kind: "template"; id: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const schemaIssues: PolicyIssue[] = useMemo(() => {
    const r = PolicySchema.safeParse(policy);
    return r.success ? [] : r.error.issues.slice(0, 6).map((i) => ({ code: "SCHEMA" as const, message: `${i.path.join(".") || "policy"}: ${i.message}` }));
  }, [policy]);
  const compiled = useMemo(() => compilePolicy(policy), [policy]);
  const assignment: Tri[] = compiled.variables.map((v) => values[v.key] ?? "T");
  const evaluation = compiled.ok ? evaluateCompiled(compiled, manualEvidence(compiled.variables, assignment)) : null;
  const issues = [...schemaIssues, ...compiled.issues];
  const issueNodes = useMemo(() => new Set(compiled.issues.map((i) => i.nodeId).filter((x): x is string => !!x)), [compiled]);
  const sel = selected ? policy.nodes.find((n) => n.id === selected) ?? null : null;

  function change(p: Policy) {
    setPolicy(p);
    setDirty(true);
  }
  function reject(reason: string) {
    setAnnounce(reason);
    toast(reason, "error");
  }
  function addItem(item: PaletteItem) {
    const r = item.kind === "condition" ? addCondition(policy, item.type) : addGate(policy, item.op);
    change(r.policy);
    setSelected(r.id);
    setAnnounce(`Added ${item.kind === "condition" ? CONDITION_META[item.type].label : `${item.op} gate`} as ${r.id}.`);
  }

  async function save() {
    if (schemaIssues.length) return toast("Fix the listed problems before saving (every gate needs at least one input).", "error");
    setBusy(true);
    try {
      let p = policy;
      const asCopy = origin === "template";
      if (asCopy || (origin !== "saved" && (await policyIdTaken(p.id)))) p = { ...p, id: await uniquePolicyId(asCopy ? `${p.name}` : p.name), name: asCopy ? `${p.name} (copy)` : p.name };
      const { issues: left } = await savePolicy(p, { fromTemplate: origin === "template" ? initial.id : undefined, organizationId: readActiveOrg() });
      setPolicy(p);
      setDirty(false);
      toast(left.length ? `Saved with ${left.length} problem(s) still to fix.` : "Policy saved in this browser.", left.length ? "info" : "success");
      if (origin !== "saved") {
        setOrigin("saved");
        router.replace(`/app/policies/editor?id=${encodeURIComponent(p.id)}`);
      }
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setBusy(false);
    }
  }

  async function del() {
    setConfirm(null);
    await removePolicy(policy.id);
    toast("Policy deleted.", "success");
    router.push("/app/policies");
  }

  async function importFile(f: File) {
    let text: string;
    try {
      text = await readFileText(f, FILE_LIMITS.policy);
    } catch (err) {
      return toast(err instanceof Error ? err.message : "Could not read the file", "error");
    }
    const r = parsePolicyText(text);
    if (!r.policy) {
      setImportIssues(r.issues);
      return toast("That file is not a valid veridocs-policy/1 document.", "error");
    }
    setImportIssues([]);
    setPolicy(r.policy);
    setOrigin("new");
    setDirty(true);
    setSelected(null);
    toast(r.ok ? `Imported “${r.policy.name}”.` : `Imported “${r.policy.name}” with ${r.issues.length} problem(s) to fix.`, r.ok ? "success" : "info");
  }

  function loadTemplate(id: string) {
    const t = POLICY_TEMPLATES.find((x) => x.id === id);
    if (!t) return;
    if (dirty) return setConfirm({ kind: "template", id: t.id });
    router.push(`/app/policies/${t.id}`);
  }

  const paletteItems: { item: PaletteItem; label: string }[] = [
    ...GATE_OPS.map((op: GateOp) => ({ item: { kind: "gate", op } as PaletteItem, label: `${op} gate` })),
    ...CONDITION_TYPES.map((type: ConditionType) => ({ item: { kind: "condition", type } as PaletteItem, label: CONDITION_META[type].label })),
  ];

  const palette = (
    <div role="toolbar" aria-label="Add conditions and gates" className="rounded-lg border border-border bg-surface-raised p-2">
      <p className="px-1 pb-1.5 text-xs text-fg-muted">
        <span className="label-caps mr-1">Palette</span> Drag onto the canvas, or press to add.
      </p>
      <div className="scrollbar-none flex gap-1.5 relative overflow-x-auto pb-0.5">
        {paletteItems.map(({ item, label }) => (
          <button
            key={label}
            type="button"
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData(DND_MIME, JSON.stringify(item));
              e.dataTransfer.effectAllowed = "copy";
            }}
            onClick={() => addItem(item)}
            className={`inline-flex min-h-10 shrink-0 cursor-grab items-center gap-1.5 rounded-md border px-2.5 text-sm active:cursor-grabbing ${item.kind === "gate" ? "border-border-strong bg-surface font-mono font-semibold" : "border-border bg-surface"} hover:border-brand/60 hover:bg-brand-soft/40`}
          >
            <span aria-hidden="true" className="text-fg-subtle">⋮⋮</span>
            {label}
          </button>
        ))}
      </div>
    </div>
  );

  const structured = (
    <div className="space-y-3 rounded-lg border border-border bg-surface-raised p-3 sm:p-4" data-testid="structured-editor">
      <label className="block text-sm font-medium" htmlFor="policy-output">
        Policy output node
      </label>
      <select id="policy-output" className="h-11 w-full rounded-md border border-border-strong bg-surface px-3 text-base sm:text-sm" value={policy.output} onChange={(e) => change({ ...policy, output: e.target.value })}>
        {!policy.nodes.some((n) => n.id === policy.output) ? <option value={policy.output}>(missing: {policy.output})</option> : null}
        {policy.nodes.map((n) => (
          <option key={n.id} value={n.id}>
            {nodeLabel(n)}
          </option>
        ))}
      </select>
      <ul className="space-y-2">
        {policy.nodes.map((n) => {
          const v = evaluation?.nodeValues.get(n.id);
          return (
            <li key={n.id}>
              <details className={`group rounded-md border ${selected === n.id ? "border-brand" : "border-border"} ${issueNodes.has(n.id) ? "border-dashed border-state-invalid" : ""} bg-surface`} open={selected === n.id} onToggle={(e) => (e.currentTarget.open ? setSelected(n.id) : selected === n.id && setSelected(null))}>
                <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-3 py-2">
                  <span aria-hidden="true" className={`size-2.5 shrink-0 rounded-full ${v === "T" ? "bg-state-verified" : v === "F" ? "bg-state-invalid" : v === "U" ? "bg-state-indeterminate" : "bg-border-strong"}`} />
                  <span className="min-w-0 flex-1 text-sm">
                    <span className="font-medium">{nodeLabel(n)}</span>
                    {n.kind === "gate" ? <span className="text-fg-muted"> ← {n.inputs.join(", ") || "no inputs"}</span> : null}
                    {policy.output === n.id ? <span className="ml-1.5 label-caps text-brand-text">output</span> : null}
                    {v ? <span className="sr-only">, currently {v === "T" ? "true" : v === "F" ? "false" : "unknown"}</span> : null}
                  </span>
                  <Icon.ChevronRight className="size-4 shrink-0 text-fg-muted transition-transform group-open:rotate-90" />
                </summary>
                <div className="border-t border-border px-3 py-3">
                  {selected === n.id ? <NodeEditor key={n.id} policy={policy} node={n} onChange={change} onSelect={setSelected} /> : null}
                </div>
              </details>
            </li>
          );
        })}
      </ul>
    </div>
  );

  const inspector = (
    <section aria-labelledby="inspector-title" className="rounded-lg border border-border bg-surface-raised p-4">
      <h2 id="inspector-title" className="label-caps">
        Properties
      </h2>
      {!sel ? <p className="mt-3 text-sm text-fg-muted">Select a node on the canvas or in the structured editor.</p> : (
        <div className="mt-3">
          <p className="mb-3 text-sm font-medium">{nodeLabel(sel)}</p>
          <NodeEditor key={sel.id} policy={policy} node={sel} onChange={change} onSelect={setSelected} />
        </div>
      )}
    </section>
  );

  const simulation = (
    <section aria-labelledby="sim-title" className="rounded-lg border border-border bg-surface-raised p-4" data-testid="policy-simulation">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="sim-title" className="label-caps">
          Live simulation
        </h2>
        <div aria-live="polite">{evaluation ? <PolicyOutcomeBadge outcome={evaluation.outcome} /> : <span className="text-sm text-fg-muted">Not compiled</span>}</div>
      </div>
      <p className="mt-1 text-xs text-fg-muted">What-if inputs set by hand. They are not verification results.</p>
      <ul className="mt-3 space-y-2.5">
        {compiled.variables.map((v) => (
          <li key={v.key} className="space-y-1">
            <p className="text-sm">
              <span className="digest mr-1.5 text-fg-muted">{varName(v.index)}</span>
              {CONDITION_META[v.condition.type].short}
            </p>
            <TriPicker label={`Value of ${varName(v.index)}`} value={values[v.key] ?? "T"} onChange={(t) => setValues((x) => ({ ...x, [v.key]: t }))} />
          </li>
        ))}
      </ul>
      {evaluation ? (
        <p className="mt-3 border-t border-border pt-3 text-xs text-fg-muted">
          NAND circuit output <span className="digest">0x{evaluation.simulation.outputsPacked}</span> · reference evaluator {evaluation.consistent ? "agrees" : <strong className="text-state-invalid">DISAGREES</strong>}.
        </p>
      ) : null}
    </section>
  );

  const labelFor = (id: string) => id;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface-raised p-3 sm:p-4">
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="label-caps">{origin === "template" ? "Built-in template · read-only" : origin === "saved" ? "Saved in this browser" : "Not saved yet"}</span>
            {dirty ? <span className="text-xs font-medium text-gold-text">Unsaved changes</span> : null}
            <LiveBadge />
          </div>
          <label className="sr-only" htmlFor="policy-name">
            Policy name
          </label>
          <input id="policy-name" value={policy.name} maxLength={120} onChange={(e) => change({ ...policy, name: e.target.value })} className="h-11 w-full min-w-0 rounded-md border border-border-strong bg-surface px-3 font-display text-lg font-medium" />
          <label className="sr-only" htmlFor="policy-desc">
            Description
          </label>
          <textarea id="policy-desc" value={policy.description} maxLength={600} rows={2} onChange={(e) => change({ ...policy, description: e.target.value })} className="w-full min-w-0 rounded-md border border-border bg-surface px-3 py-2 text-base text-fg-muted sm:text-sm" placeholder="What this policy checks" />
        </div>
        <div className="flex flex-wrap gap-2">
          <label className="sr-only" htmlFor="load-template">
            Start from a template
          </label>
          <select id="load-template" className="h-11 min-w-0 rounded-md border border-border-strong bg-surface px-3 text-base sm:text-sm" value="" onChange={(e) => e.target.value && loadTemplate(e.target.value)}>
            <option value="">Templates…</option>
            {POLICY_TEMPLATES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <Button variant="secondary" onClick={() => fileRef.current?.click()}>
            <Icon.Upload className="size-4" /> Import
          </Button>
          <input ref={fileRef} type="file" accept="application/json,.json" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void importFile(f); }} />
          <Button variant="secondary" onClick={() => downloadBytes(policyFilename(policy), new TextEncoder().encode(JSON.stringify(policy, null, 2) + "\n"), "application/json")}>
            Export JSON
          </Button>
          <Button
            variant="secondary"
            disabled={!compiled.ok}
            onClick={() => {
              stashPolicyHandoff({ kind: "policy", policy });
              router.push("/app/circuits");
            }}
          >
            <Icon.Circuit className="size-4" /> Circuit explorer
          </Button>
          {origin === "saved" ? (
            <Button variant="danger" onClick={() => setConfirm({ kind: "delete" })}>
              Delete
            </Button>
          ) : null}
          <Button onClick={() => void save()} disabled={busy}>
            {origin === "template" ? "Save a copy" : "Save"}
          </Button>
        </div>
      </div>

      <IssueList issues={importIssues} />
      <IssueList issues={issues} onSelect={setSelected} />
      <p className="sr-only" aria-live="assertive">
        {announce}
      </p>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="min-w-0 space-y-3">
          {palette}
          <div className="flex items-center justify-between gap-2">
            <Tabs label="Editor view" variant="pill" value={tab} onChange={setTab} tabs={[{ id: "canvas", label: "Visual canvas" }, { id: "structured", label: "Structured editor" }]} className="min-w-0 flex-1">
              {(v) =>
                v === "canvas" ? (
                  <div className="space-y-2">
                    <PolicyCanvas policy={policy} onChange={change} selected={selected} onSelect={setSelected} values={evaluation?.nodeValues} outcome={evaluation?.outcome} issueNodes={issueNodes} onReject={reject} />
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-fg-muted">
                      <span>Connect a node’s right dot to a gate’s left dot. Select and press Delete to remove. Invalid and circular connections are refused.</span>
                      <Button size="sm" variant="secondary" onClick={() => setFull(true)}>
                        Full screen
                      </Button>
                    </div>
                  </div>
                ) : (
                  structured
                )
              }
            </Tabs>
          </div>
        </div>
        <div className="space-y-4">
          {tab === "canvas" ? inspector : null}
          {simulation}
        </div>
      </div>

      <section aria-labelledby="analysis-title" className="space-y-3">
        <h2 id="analysis-title" className="font-display text-lg font-medium">
          Analysis
        </h2>
        <CircuitFacts compiled={compiled} />
        <CircuitHonestyNote />
        <Tabs
          label="Analysis views"
          value={lower}
          onChange={setLower}
          tabs={[
            { id: "explain", label: "Step-by-step" },
            { id: "truth", label: "Truth table" },
            { id: "expr", label: "Boolean expression" },
            { id: "json", label: "Policy JSON" },
          ]}
        >
          {(v) => (
            <div className="pt-3">
              {v === "explain" ? evaluation ? <ExplanationList steps={evaluation.steps} labelFor={labelFor} /> : <p className="text-sm text-fg-muted">Fix the policy problems to see the evaluation.</p> : null}
              {v === "truth" ? <TruthTable compiled={compiled} current={evaluation ? assignment : undefined} /> : null}
              {v === "expr" ? (
                compiled.ok ? (
                  <div className="space-y-3">
                    <ul className="space-y-1 text-sm">
                      {compiled.variables.map((x) => (
                        <li key={x.key}>
                          <span className="digest mr-2 text-fg-muted">{varName(x.index)}</span>
                          {nodeLabel(policy.nodes.find((n) => n.id === x.nodeIds[0]))}: <span className="text-fg-muted">{CONDITION_META[x.condition.type].computedBy}</span>
                        </li>
                      ))}
                    </ul>
                    <ExpressionBlock compiled={compiled} />
                  </div>
                ) : (
                  <p className="text-sm text-fg-muted">Fix the policy problems to see the expression.</p>
                )
              ) : null}
              {v === "json" ? (
                <pre tabIndex={0} className="max-h-96 overflow-auto rounded-lg border border-border bg-surface p-3 font-mono text-xs">
                  {JSON.stringify(policy, null, 2)}
                </pre>
              ) : null}
            </div>
          )}
        </Tabs>
      </section>

      <Dialog open={full} onClose={() => setFull(false)} title={`${policy.name} · canvas`} variant="fullscreen">
        {full ? <PolicyCanvas policy={policy} onChange={change} selected={selected} onSelect={setSelected} values={evaluation?.nodeValues} outcome={evaluation?.outcome} issueNodes={issueNodes} onReject={reject} className="h-[calc(100dvh-8rem)]" /> : null}
      </Dialog>

      <Dialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title={confirm?.kind === "delete" ? "Delete this policy?" : "Discard unsaved changes?"}
        description={confirm?.kind === "delete" ? `“${policy.name}” will be removed from this browser. This cannot be undone.` : "Opening the template replaces the current policy. Unsaved changes are lost."}
      >
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirm(null)} autoFocus>
            Cancel
          </Button>
          {confirm?.kind === "delete" ? (
            <Button variant="danger" onClick={() => void del()}>
              Delete policy
            </Button>
          ) : (
            <Button
              onClick={() => {
                const target = confirm?.kind === "template" ? confirm.id : null;
                setConfirm(null);
                if (target) router.push(`/app/policies/${target}`);
              }}
            >
              Discard and open
            </Button>
          )}
        </div>
      </Dialog>
    </div>
  );
}
