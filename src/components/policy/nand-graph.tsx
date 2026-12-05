"use client";

import "@xyflow/react/dist/style.css";
import { Background, Controls, type Edge, Handle, type Node, type NodeProps, Position, ReactFlow } from "@xyflow/react";
import { useMemo, useSyncExternalStore } from "react";
import { subscribeTheme } from "@/client/theme";
import type { PolicyCircuit } from "@/domain/policy/compiler";

const isDark = () => document.documentElement.classList.contains("dark");
export const MAX_DRAWN_GATES = 400;

type SigData = { label: string; value: number | null; kind: "input" | "gate" | "output" | "const"; current?: boolean };

function SignalNode({ data }: NodeProps<Node<SigData>>) {
  const on = data.value === 1;
  const known = data.value !== null;
  const shape = data.kind === "gate" || data.kind === "output" ? "rounded-full" : "rounded-md";
  return (
    <div
      className={`flex min-w-12 items-center justify-center gap-1 border-2 px-2 py-1 font-mono text-[0.7rem] font-semibold shadow-sm ${shape} ${
        !known ? "border-border bg-surface-muted text-fg-subtle" : on ? "border-brand bg-brand text-brand-fg" : "border-border-strong bg-surface-raised text-fg"
      } ${data.current ? "ring-2 ring-gold ring-offset-2 ring-offset-surface" : ""} ${data.kind === "output" ? "outline-2 outline-offset-2 outline-fg" : ""}`}
    >
      {data.kind !== "input" && data.kind !== "const" ? <Handle type="target" position={Position.Left} className="!size-1.5 !min-h-0 !min-w-0 !border-0 !bg-fg-muted" /> : null}
      <span>{data.label}</span>
      <span aria-hidden="true">{known ? `=${data.value}` : ""}</span>
      <Handle type="source" position={Position.Right} className="!size-1.5 !min-h-0 !min-w-0 !border-0 !bg-fg-muted" />
    </div>
  );
}
const nodeTypes = { sig: SignalNode };

/** Read-only drawing of the compiled NAND netlist, left (inputs) to right (outputs). */
export default function NandGraph({ circuit, signals, step, name, className = "h-[26rem]" }: { circuit: PolicyCircuit; signals?: Uint8Array; step: number; name: (s: number) => string; className?: string }) {
  const dark = useSyncExternalStore(subscribeTheme, isDark, () => false);
  const { nodes, edges } = useMemo(() => {
    const depth = new Map<number, number>();
    const used = new Set<number>();
    for (const g of circuit.gates) {
      used.add(g.a);
      used.add(g.b);
      depth.set(g.out, 1 + Math.max(depth.get(g.a) ?? 0, depth.get(g.b) ?? 0));
    }
    const rows = new Map<number, number>();
    const pos = (s: number) => {
      const col = depth.get(s) ?? 0;
      const r = rows.get(col) ?? 0;
      rows.set(col, r + 1);
      return { x: col * 120, y: r * 56 };
    };
    const evaluated = (s: number) => (s < 2 + circuit.nIn || circuit.gates.findIndex((g) => g.out === s) < step);
    const value = (s: number) => (signals && evaluated(s) ? signals[s] : null);
    const nodes: Node[] = [];
    for (const s of [0, 1]) if (used.has(s)) nodes.push({ id: `s${s}`, type: "sig", position: pos(s), data: { label: String(s), value: s, kind: "const" } satisfies SigData, ariaLabel: `Constant ${s}` });
    for (const i of circuit.inputs) nodes.push({ id: `s${i.signal}`, type: "sig", position: pos(i.signal), data: { label: name(i.signal), value: value(i.signal), kind: "input" } satisfies SigData, ariaLabel: `Input ${name(i.signal)}` });
    circuit.gates.forEach((g, k) => {
      const isOut = g.out === circuit.outputs[0] || g.out === circuit.outputs[1];
      nodes.push({
        id: `s${g.out}`,
        type: "sig",
        position: pos(g.out),
        data: { label: isOut ? (g.out === circuit.outputs[0] ? "PASS" : "FAIL") : name(g.out), value: value(g.out), kind: isOut ? "output" : "gate", current: k === step - 1 } satisfies SigData,
        ariaLabel: `NAND gate ${name(g.out)} of ${name(g.a)} and ${name(g.b)}`,
      });
    });
    const edges: Edge[] = [];
    circuit.gates.forEach((g) => {
      const ins = g.a === g.b ? [g.a] : [g.a, g.b];
      for (const s of ins) edges.push({ id: `e${s}-${g.out}`, source: `s${s}`, target: `s${g.out}`, className: value(s) === 1 ? "vd-edge-on" : "" });
    });
    return { nodes, edges };
  }, [circuit, signals, step, name]);

  return (
    <div className={`overflow-hidden rounded-lg border border-border bg-surface-raised ${className}`} role="group" aria-label="NAND circuit diagram. The gate list beside it gives the same information as text.">
      <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} fitView fitViewOptions={{ padding: 0.1 }} forceColorMode={dark ? "dark" : "light"} nodesDraggable={false} nodesConnectable={false} elementsSelectable={false} minZoom={0.15} maxZoom={2} proOptions={{ hideAttribution: false }}>
        <Background gap={20} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}
