/**
 * Deterministic left-to-right layered layout for policy graphs: conditions in
 * column 0, each gate one column right of its deepest input. Pure.
 */
import { nodeMap, topoFrom } from "./parser";
import type { Policy } from "./schema";

export const COL_W = 240;
export const ROW_H = 128;

export function autoLayout(p: Policy): Record<string, [number, number]> {
  const nodes = nodeMap(p);
  const col = new Map<string, number>();
  const order = nodes.has(p.output) ? topoFrom(p.output, nodes) : [];
  const rest = p.nodes.map((n) => n.id).filter((id) => !order.includes(id));
  for (const id of [...order, ...rest]) {
    const n = nodes.get(id)!;
    col.set(id, n.kind === "gate" ? 1 + Math.max(0, ...n.inputs.map((i) => col.get(i) ?? 0)) : 0);
  }
  const rows = new Map<number, number>();
  const out: Record<string, [number, number]> = {};
  for (const id of [...order, ...rest]) {
    const c = col.get(id) ?? 0;
    const r = rows.get(c) ?? 0;
    rows.set(c, r + 1);
    out[id] = [c * COL_W, r * ROW_H];
  }
  // Centre each gate column vertically against column 0.
  const tallest = Math.max(1, ...rows.values());
  for (const id of Object.keys(out)) {
    const c = col.get(id) ?? 0;
    const n = rows.get(c) ?? 1;
    out[id][1] += ((tallest - n) * ROW_H) / 2;
  }
  return out;
}
