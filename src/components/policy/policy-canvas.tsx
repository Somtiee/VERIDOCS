"use client";

import "@xyflow/react/dist/style.css";
import {
  Background,
  type Connection,
  Controls,
  type Edge,
  type EdgeChangeset,
  Handle,
  type Node,
  type NodeChangeset,
  type NodeProps,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
} from "@xyflow/react";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { subscribeTheme } from "@/client/theme";
import { CONDITION_META, describeCondition } from "@/domain/policy/conditions";
import { addCondition, addGate, canConnect, connect, disconnect, moveNode, removeNode, setOutput } from "@/domain/policy/edit";
import { autoLayout } from "@/domain/policy/layout";
import { OUTCOME_LABEL, type PolicyOutcome, TRI_LABEL, type Tri } from "@/domain/policy/logic";
import type { GateOp, Policy } from "@/domain/policy/schema";
import { DND_MIME, type PaletteItem } from "./palette";


const isDark = () => document.documentElement.classList.contains("dark");
const OUT_ID = "__out";

const TONE: Record<Tri, string> = { T: "border-state-verified", F: "border-state-invalid", U: "border-state-indeterminate" };
const DOT: Record<Tri, string> = { T: "bg-state-verified", F: "bg-state-invalid", U: "bg-state-indeterminate" };

type CondData = { label: string; sub: string; value?: Tri; issue?: boolean };
type GateData = { op: GateOp; value?: Tri; inputs: number; issue?: boolean };
type OutData = { outcome?: PolicyOutcome };

function ValueTag({ value }: { value?: Tri }) {
  if (!value) return null;
  return (
    <span className="inline-flex items-center gap-1 text-[0.65rem] font-semibold uppercase tracking-wider text-fg-muted">
      <span aria-hidden="true" className={`size-2 rounded-full ${DOT[value]}`} />
      {TRI_LABEL[value]}
    </span>
  );
}

function ConditionNode({ data, selected }: NodeProps<Node<CondData>>) {
  return (
    <div className={`w-52 rounded-lg border-2 bg-surface-raised px-3 py-2 text-left shadow-sm ${data.value ? TONE[data.value] : "border-border-strong"} ${selected ? "ring-2 ring-focus ring-offset-2 ring-offset-surface" : ""} ${data.issue ? "outline-2 outline-dashed outline-state-invalid" : ""}`}>
      <p className="label-caps">Condition</p>
      <p className="mt-0.5 text-sm font-medium leading-snug text-fg">{data.label}</p>
      {data.sub ? <p className="mt-0.5 line-clamp-2 text-xs text-fg-muted">{data.sub}</p> : null}
      <div className="mt-1">
        <ValueTag value={data.value} />
      </div>
      <Handle type="source" position={Position.Right} className="!size-3 !border-2 !border-surface !bg-brand" />
    </div>
  );
}

function GateNode({ data, selected }: NodeProps<Node<GateData>>) {
  return (
    <div className={`flex min-w-28 flex-col items-center rounded-xl border-2 bg-surface-raised px-4 py-2 shadow-sm ${data.value ? TONE[data.value] : "border-border-strong"} ${selected ? "ring-2 ring-focus ring-offset-2 ring-offset-surface" : ""} ${data.issue ? "outline-2 outline-dashed outline-state-invalid" : ""}`}>
      <Handle type="target" position={Position.Left} className="!size-3 !border-2 !border-surface !bg-fg-muted" />
      <p className="font-mono text-base font-bold text-fg">{data.op}</p>
      <p className="text-[0.65rem] text-fg-muted">
        {data.inputs} input{data.inputs === 1 ? "" : "s"}
      </p>
      <ValueTag value={data.value} />
      <Handle type="source" position={Position.Right} className="!size-3 !border-2 !border-surface !bg-brand" />
    </div>
  );
}

function OutputNode({ data }: NodeProps<Node<OutData>>) {
  const tone = data.outcome === "SATISFIED" ? "bg-state-verified" : data.outcome === "NOT_SATISFIED" ? "bg-state-invalid" : data.outcome === "UNRESOLVED" ? "bg-state-indeterminate" : "bg-fg-muted";
  return (
    <div className={`rounded-lg px-4 py-2 text-surface shadow-md ${tone}`}>
      <Handle type="target" position={Position.Left} className="!size-3 !border-2 !border-surface !bg-fg" />
      <p className="text-[0.65rem] font-semibold uppercase tracking-wider opacity-90">Output</p>
      <p className="text-sm font-bold">{data.outcome ? OUTCOME_LABEL[data.outcome].replace("Policy ", "") : "Not compiled"}</p>
    </div>
  );
}

const nodeTypes = { condition: ConditionNode, gate: GateNode, output: OutputNode };

export interface PolicyCanvasProps {
  policy: Policy;
  onChange: (p: Policy) => void;
  selected: string | null;
  onSelect: (id: string | null) => void;
  /** Current value of each policy node (from the step-by-step evaluation). */
  values?: Map<string, Tri>;
  outcome?: PolicyOutcome;
  issueNodes?: Set<string>;
  onReject?: (reason: string) => void;
  className?: string;
}

function Canvas({ policy, onChange, selected, onSelect, values, outcome, issueNodes, onReject, className = "h-[30rem]" }: PolicyCanvasProps) {
  const dark = useSyncExternalStore(subscribeTheme, isDark, () => false);
  const flow = useReactFlow();
  const [dragPos, setDragPos] = useState<Record<string, { x: number; y: number }>>({});
  const layout = useMemo(() => ({ ...autoLayout(policy), ...(policy.layout ?? {}) }), [policy]);
  const boxRef = useRef<HTMLDivElement>(null);

  // Fit whenever the container gets a new non-zero size: a dialog lays out after this mounts (React Flow's own
  // initial fit then sees a 0×0 box), and phones rotate.
  useEffect(() => {
    const el = boxRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    let last = "";
    let frame = 0;
    const ro = new ResizeObserver(() => {
      const size = `${el.clientWidth}x${el.clientHeight}`;
      if (size === last || el.clientWidth === 0 || el.clientHeight === 0) return;
      last = size;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => void flow.fitView({ padding: 0.15, maxZoom: 1.1 }));
    });
    ro.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
    };
  }, [flow]);

  const nodes: Node[] = useMemo(() => {
    const out: Node[] = policy.nodes.map((n) => {
      const [x, y] = layout[n.id] ?? [0, 0];
      const position = dragPos[n.id] ?? { x, y };
      const value = values?.get(n.id);
      const issue = issueNodes?.has(n.id);
      if (n.kind === "condition") {
        const meta = CONDITION_META[n.condition.type];
        const desc = describeCondition(n.condition);
        return {
          id: n.id,
          type: "condition",
          position,
          selected: selected === n.id,
          data: { label: meta.label, sub: desc === meta.label ? "" : desc, value, issue } satisfies CondData,
          ariaLabel: `Condition ${n.id}: ${desc}${value ? `, currently ${TRI_LABEL[value]}` : ""}`,
        };
      }
      return {
        id: n.id,
        type: "gate",
        position,
        selected: selected === n.id,
        data: { op: n.op, value, inputs: n.inputs.length, issue } satisfies GateData,
        ariaLabel: `${n.op} gate ${n.id} with ${n.inputs.length} input${n.inputs.length === 1 ? "" : "s"}${value ? `, currently ${TRI_LABEL[value]}` : ""}`,
      };
    });
    const oy = (layout[policy.output] ?? [0, 0])[1];
    const maxX = Math.max(0, ...Object.values(layout).map(([x]) => x));
    out.push({ id: OUT_ID, type: "output", position: dragPos[OUT_ID] ?? { x: maxX + 260, y: oy }, data: { outcome } satisfies OutData, deletable: false, selectable: false, ariaLabel: `Policy output: ${outcome ? OUTCOME_LABEL[outcome] : "not compiled"}` });
    return out;
  }, [policy, layout, dragPos, values, selected, outcome, issueNodes]);

  const edges: Edge[] = useMemo(() => {
    const e: Edge[] = [];
    for (const n of policy.nodes) {
      if (n.kind !== "gate") continue;
      for (const i of n.inputs) {
        const v = values?.get(i);
        e.push({ id: `${i}->${n.id}`, source: i, target: n.id, className: v === "T" ? "vd-edge-on" : "", ariaLabel: `Connection from ${i} to ${n.id}` });
      }
    }
    if (policy.nodes.some((n) => n.id === policy.output)) e.push({ id: `${policy.output}->${OUT_ID}`, source: policy.output, target: OUT_ID, deletable: false, className: values?.get(policy.output) === "T" ? "vd-edge-on" : "" });
    return e;
  }, [policy, values]);

  const check = (c: Connection | Edge) => {
    if (!c.source || !c.target) return { ok: false as const, reason: "Incomplete connection." };
    if (c.target === OUT_ID) return c.source === OUT_ID ? { ok: false as const, reason: "Invalid." } : { ok: true as const };
    return canConnect(policy, c.source, c.target);
  };

  function onConnect(c: Connection) {
    const r = check(c);
    if (!r.ok) return onReject?.(r.reason);
    onChange(c.target === OUT_ID ? setOutput(policy, c.source) : connect(policy, c.source, c.target));
  }

  function onNodesChange(changes: NodeChangeset) {
    for (const ch of changes.toArray()) {
      if (ch.type === "position" && ch.position) {
        const pos = ch.position;
        if (ch.dragging) setDragPos((d) => ({ ...d, [ch.id]: pos }));
        else if (ch.id !== OUT_ID) {
          onChange(moveNode(policy, ch.id, [pos.x, pos.y]));
          setDragPos((d) => {
            const { [ch.id]: _drop, ...rest } = d;
            void _drop;
            return rest;
          });
        }
      }
      if (ch.type === "select" && ch.selected && ch.id !== OUT_ID) onSelect(ch.id);
      if (ch.type === "remove" && ch.id !== OUT_ID) onChange(removeNode(policy, ch.id));
    }
  }

  function onEdgesChange(changes: EdgeChangeset) {
    let p = policy;
    for (const ch of changes.toArray()) {
      if (ch.type !== "remove") continue;
      const [source, target] = ch.id.split("->");
      if (target && target !== OUT_ID) p = disconnect(p, source, target);
    }
    if (p !== policy) onChange(p);
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    const raw = e.dataTransfer.getData(DND_MIME);
    if (!raw) return;
    let item: PaletteItem;
    try {
      item = JSON.parse(raw) as PaletteItem;
    } catch {
      return;
    }
    const pos = flow.screenToFlowPosition({ x: e.clientX, y: e.clientY });
    const at: [number, number] = [Math.round(pos.x), Math.round(pos.y)];
    const r = item.kind === "condition" && item.type in CONDITION_META ? addCondition(policy, item.type, at) : item.kind === "gate" ? addGate(policy, item.op, at) : null;
    if (!r) return;
    onChange(r.policy);
    onSelect(r.id);
  }

  return (
    <div
      ref={boxRef}
      className={`overflow-hidden rounded-lg border border-border bg-surface-raised ${className}`}
      role="group"
      aria-label="Policy circuit canvas. Drag conditions and gates from the palette, connect output dots to input dots. The structured editor offers the same edits by keyboard."
      data-testid="policy-canvas"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes(DND_MIME)) {
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
        }
      }}
      onDrop={onDrop}
    >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        isValidConnection={(c) => check(c).ok}
        onPaneClick={() => onSelect(null)}
        deleteKeyCode={["Delete", "Backspace"]}
        fitView
        fitViewOptions={{ padding: 0.15, maxZoom: 1.1 }}
        forceColorMode={dark ? "dark" : "light"}
        minZoom={0.25}
        maxZoom={2}
        proOptions={{ hideAttribution: false }}
      >
        <Background gap={20} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}

/** Editable React Flow (MIT) canvas. Lazy-loaded by the workbench via next/dynamic. */
export default function PolicyCanvas(props: PolicyCanvasProps) {
  return (
    <ReactFlowProvider>
      <Canvas {...props} />
    </ReactFlowProvider>
  );
}
