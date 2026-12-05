/**
 * Policy parser: text → JSON → schema validation (schema.ts) → semantic graph
 * analysis. Separate stages so the editor can report every problem at once.
 * Errors block compilation; nothing is "repaired" silently.
 */
import { canonicalize } from "@/lib/crypto/canonical";
import { type Condition } from "./conditions";
import { type GateNode, type Policy, POLICY_LIMITS, PolicySchema, type PolicyNode } from "./schema";

export type IssueCode =
  | "TOO_LARGE"
  | "NOT_JSON"
  | "SCHEMA"
  | "DUPLICATE_ID"
  | "UNKNOWN_REFERENCE"
  | "OUTPUT_MISSING"
  | "ARITY"
  | "DUPLICATE_INPUT"
  | "CYCLE"
  | "DISCONNECTED"
  | "TOO_DEEP"
  | "TOO_MANY_CONDITIONS"
  | "EXPANSION_LIMIT";

export interface PolicyIssue {
  code: IssueCode;
  message: string;
  nodeId?: string;
  path?: string;
}

export type ParseResult = { ok: true; policy: Policy; issues: [] } | { ok: false; policy?: Policy; issues: PolicyIssue[] };

/** Stage 1–3: size, JSON, strict schema. */
export function parsePolicyText(text: string): ParseResult {
  const bytes = new TextEncoder().encode(text).length;
  if (bytes > POLICY_LIMITS.maxBytes) return { ok: false, issues: [{ code: "TOO_LARGE", message: `Policy is ${bytes} bytes; the limit is ${POLICY_LIMITS.maxBytes}.` }] };
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, issues: [{ code: "NOT_JSON", message: "The file is not valid JSON." }] };
  }
  return parsePolicyObject(json);
}

export function parsePolicyObject(json: unknown): ParseResult {
  const parsed = PolicySchema.safeParse(json);
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.slice(0, 20).map((i) => ({ code: "SCHEMA" as const, path: i.path.join("."), message: `${i.path.join(".") || "(root)"}: ${i.message}` })),
    };
  }
  const issues = analyzePolicy(parsed.data);
  return issues.length ? { ok: false, policy: parsed.data, issues } : { ok: true, policy: parsed.data, issues: [] };
}

/** Canonical identity of a condition: two nodes with the same type and params are the same circuit input. */
export const conditionKey = (c: Condition) => canonicalize(c);

export function nodeMap(p: Policy) {
  const m = new Map<string, PolicyNode>();
  for (const n of p.nodes) if (!m.has(n.id)) m.set(n.id, n);
  return m;
}

/** Stage 4: semantic checks on a schema-valid policy. */
export function analyzePolicy(p: Policy): PolicyIssue[] {
  const issues: PolicyIssue[] = [];
  const seen = new Set<string>();
  for (const n of p.nodes) {
    if (seen.has(n.id)) issues.push({ code: "DUPLICATE_ID", nodeId: n.id, message: `Node id “${n.id}” is used more than once.` });
    seen.add(n.id);
  }
  const nodes = nodeMap(p);
  if (!nodes.has(p.output)) issues.push({ code: "OUTPUT_MISSING", message: `The output refers to “${p.output}”, which is not a node.` });

  for (const n of p.nodes) {
    if (n.kind !== "gate") continue;
    if (n.op === "NOT" && n.inputs.length !== 1) issues.push({ code: "ARITY", nodeId: n.id, message: `NOT gate “${n.id}” needs exactly one input (has ${n.inputs.length}).` });
    if (n.op !== "NOT" && n.inputs.length < 2) issues.push({ code: "ARITY", nodeId: n.id, message: `${n.op} gate “${n.id}” needs at least two inputs (has ${n.inputs.length}).` });
    if (new Set(n.inputs).size !== n.inputs.length) issues.push({ code: "DUPLICATE_INPUT", nodeId: n.id, message: `Gate “${n.id}” is connected to the same input more than once.` });
    for (const i of n.inputs) {
      if (!nodes.has(i)) issues.push({ code: "UNKNOWN_REFERENCE", nodeId: n.id, message: `Gate “${n.id}” refers to “${i}”, which is not a node.` });
    }
  }

  const cycle = findCycle(p, nodes);
  if (cycle) issues.push({ code: "CYCLE", nodeId: cycle[0], message: `Circular dependency: ${cycle.join(" → ")}.` });

  if (nodes.has(p.output)) {
    const reach = reachable(p, nodes);
    for (const n of p.nodes) if (!reach.has(n.id)) issues.push({ code: "DISCONNECTED", nodeId: n.id, message: `Node “${n.id}” is not connected to the output.` });
    if (!cycle) {
      const depth = depthOf(p.output, nodes);
      if (depth > POLICY_LIMITS.maxDepth) issues.push({ code: "TOO_DEEP", message: `The policy is ${depth} gates deep; the limit is ${POLICY_LIMITS.maxDepth}.` });
      const expanded = expandedSize(p.output, nodes);
      if (expanded > POLICY_LIMITS.maxExpandedNodes) issues.push({ code: "EXPANSION_LIMIT", message: `Shared sub-graphs expand to more than ${POLICY_LIMITS.maxExpandedNodes} nodes.` });
    }
  }
  const distinct = new Set(p.nodes.filter((n) => n.kind === "condition").map((n) => conditionKey(n.condition)));
  if (distinct.size > POLICY_LIMITS.maxConditions) issues.push({ code: "TOO_MANY_CONDITIONS", message: `${distinct.size} distinct conditions; the limit is ${POLICY_LIMITS.maxConditions}.` });
  return issues;
}

const inputsOf = (n: PolicyNode | undefined) => (n?.kind === "gate" ? n.inputs : []);

/** Iterative DFS (no recursion limit on hostile input). Returns one cycle as a node list, or null. */
export function findCycle(p: Policy, nodes = nodeMap(p)): string[] | null {
  const color = new Map<string, 0 | 1 | 2>();
  for (const start of p.nodes.map((n) => n.id)) {
    if (color.get(start)) continue;
    const stack: { id: string; i: number }[] = [{ id: start, i: 0 }];
    const path: string[] = [start];
    color.set(start, 1);
    while (stack.length) {
      const top = stack[stack.length - 1];
      const ins = inputsOf(nodes.get(top.id));
      if (top.i < ins.length) {
        const next = ins[top.i++];
        if (!nodes.has(next)) continue;
        const c = color.get(next) ?? 0;
        if (c === 1) return [...path.slice(path.indexOf(next)), next];
        if (c === 0) {
          color.set(next, 1);
          stack.push({ id: next, i: 0 });
          path.push(next);
        }
      } else {
        color.set(top.id, 2);
        stack.pop();
        path.pop();
      }
    }
  }
  return null;
}

function reachable(p: Policy, nodes: Map<string, PolicyNode>): Set<string> {
  const seen = new Set<string>([p.output]);
  const todo = [p.output];
  while (todo.length) {
    for (const i of inputsOf(nodes.get(todo.pop()!))) {
      if (nodes.has(i) && !seen.has(i)) {
        seen.add(i);
        todo.push(i);
      }
    }
  }
  return seen;
}

/** Gate depth of an acyclic graph (conditions have depth 0). */
export function depthOf(id: string, nodes: Map<string, PolicyNode>, memo = new Map<string, number>()): number {
  const order = topoFrom(id, nodes);
  for (const nid of order) {
    const n = nodes.get(nid);
    memo.set(nid, n?.kind === "gate" ? 1 + Math.max(0, ...n.inputs.filter((i) => nodes.has(i)).map((i) => memo.get(i) ?? 0)) : 0);
  }
  return memo.get(id) ?? 0;
}

function expandedSize(id: string, nodes: Map<string, PolicyNode>): number {
  const memo = new Map<string, number>();
  for (const nid of topoFrom(id, nodes)) {
    const n = nodes.get(nid);
    const size = n?.kind === "gate" ? 1 + n.inputs.filter((i) => nodes.has(i)).reduce((s, i) => s + (memo.get(i) ?? 0), 0) : 1;
    memo.set(nid, Math.min(size, Number.MAX_SAFE_INTEGER));
  }
  return memo.get(id) ?? 0;
}

/** Post-order of the sub-graph below `id` (inputs before the gates that use them). Assumes no cycle. */
export function topoFrom(id: string, nodes: Map<string, PolicyNode>): string[] {
  const out: string[] = [];
  const done = new Set<string>();
  const stack: { id: string; i: number }[] = [{ id, i: 0 }];
  const onStack = new Set<string>([id]);
  while (stack.length) {
    const top = stack[stack.length - 1];
    const ins = inputsOf(nodes.get(top.id));
    if (top.i < ins.length) {
      const next = ins[top.i++];
      if (nodes.has(next) && !done.has(next) && !onStack.has(next)) {
        stack.push({ id: next, i: 0 });
        onStack.add(next);
      }
    } else {
      stack.pop();
      onStack.delete(top.id);
      if (!done.has(top.id)) {
        done.add(top.id);
        out.push(top.id);
      }
    }
  }
  return out;
}

export const isGate = (n: PolicyNode): n is GateNode => n.kind === "gate";
