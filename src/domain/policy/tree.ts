/**
 * Editable policy tree used by the PolicyEngine editor. Pure and immutable:
 * every operation returns a new tree. Converts to/from the evaluator's Expr.
 */
import type { Expr } from "./expression";

export type PolicyNode<K extends string> =
  | { id: string; kind: "group"; op: "AND" | "OR"; not: boolean; children: PolicyNode<K>[] }
  | { id: string; kind: "cond"; key: K; not: boolean };

let seq = 0;
export const newId = () => `n${(++seq).toString(36)}${Date.now().toString(36).slice(-3)}`;

export function fromExpr<K extends string>(e: Expr<K>, negate = false): PolicyNode<K> {
  if (e.op === "NOT") return fromExpr(e.arg, !negate);
  if (e.op === "PRED") return { id: newId(), kind: "cond", key: e.key, not: negate };
  return { id: newId(), kind: "group", op: e.op, not: negate, children: e.args.map((a) => fromExpr(a)) };
}

export function toExpr<K extends string>(n: PolicyNode<K>): Expr<K> {
  const core: Expr<K> = n.kind === "cond" ? { op: "PRED", key: n.key } : { op: n.op, args: n.children.map(toExpr) };
  return n.not ? { op: "NOT", arg: core } : core;
}

export function find<K extends string>(n: PolicyNode<K>, id: string): PolicyNode<K> | null {
  if (n.id === id) return n;
  if (n.kind === "group") for (const c of n.children) {
    const f = find(c, id);
    if (f) return f;
  }
  return null;
}

export function parentOf<K extends string>(n: PolicyNode<K>, id: string): Extract<PolicyNode<K>, { kind: "group" }> | null {
  if (n.kind !== "group") return null;
  if (n.children.some((c) => c.id === id)) return n;
  for (const c of n.children) {
    const p = parentOf(c, id);
    if (p) return p;
  }
  return null;
}

export function update<K extends string>(n: PolicyNode<K>, id: string, fn: (x: PolicyNode<K>) => PolicyNode<K>): PolicyNode<K> {
  if (n.id === id) return fn(n);
  if (n.kind === "group") return { ...n, children: n.children.map((c) => update(c, id, fn)) };
  return n;
}

/** Removes a node (never the root). */
export function remove<K extends string>(n: PolicyNode<K>, id: string): PolicyNode<K> {
  if (n.kind !== "group") return n;
  return { ...n, children: n.children.filter((c) => c.id !== id).map((c) => remove(c, id)) };
}

/** Appends a child to the group `groupId` (or to the parent group of a condition). */
export function addChild<K extends string>(root: PolicyNode<K>, targetId: string, child: PolicyNode<K>): PolicyNode<K> {
  const target = find(root, targetId);
  const groupId = target?.kind === "group" ? target.id : parentOf(root, targetId)?.id ?? root.id;
  return update(root, groupId, (g) => (g.kind === "group" ? { ...g, children: [...g.children, child] } : g));
}

/** Moves a node up (-1) or down (+1) within its parent group. */
export function move<K extends string>(root: PolicyNode<K>, id: string, delta: -1 | 1): PolicyNode<K> {
  const p = parentOf(root, id);
  if (!p) return root;
  const i = p.children.findIndex((c) => c.id === id);
  const j = i + delta;
  if (j < 0 || j >= p.children.length) return root;
  const kids = [...p.children];
  [kids[i], kids[j]] = [kids[j], kids[i]];
  return update(root, p.id, (g) => ({ ...(g as typeof p), children: kids }));
}

export function count<K extends string>(n: PolicyNode<K>): number {
  return n.kind === "cond" ? 1 : 1 + n.children.reduce((s, c) => s + count(c), 0);
}
