/**
 * Pure, immutable editing operations on a policy graph, shared by the React
 * Flow canvas and the keyboard/mobile structured editor. `canConnect` is the
 * single source of truth for invalid-connection prevention.
 */
import { CONDITION_META, type Condition, type ConditionType } from "./conditions";
import { nodeMap } from "./parser";
import { type GateOp, type Policy, POLICY_FORMAT, POLICY_LIMITS, type PolicyNode } from "./schema";

/** A connection: `source` feeds `target` (target lists source among its inputs). */
export function canConnect(p: Policy, source: string, target: string): { ok: true } | { ok: false; reason: string } {
  const nodes = nodeMap(p);
  const s = nodes.get(source);
  const t = nodes.get(target);
  if (!s || !t) return { ok: false, reason: "Both ends must be nodes in this policy." };
  if (source === target) return { ok: false, reason: "A node cannot feed itself." };
  if (t.kind === "condition") return { ok: false, reason: "Conditions are circuit inputs; they cannot receive connections." };
  if (t.inputs.includes(source)) return { ok: false, reason: "These nodes are already connected." };
  if (t.op === "NOT" && t.inputs.length >= 1) return { ok: false, reason: "A NOT gate takes exactly one input. Remove its current input first." };
  if (t.inputs.length >= POLICY_LIMITS.maxFanIn) return { ok: false, reason: `A gate takes at most ${POLICY_LIMITS.maxFanIn} inputs.` };
  if (dependsOn(nodes, source, target)) return { ok: false, reason: "That connection would create a circular dependency." };
  return { ok: true };
}

/** True when `from` (transitively) reads `needle` among its inputs. */
function dependsOn(nodes: Map<string, PolicyNode>, from: string, needle: string): boolean {
  const seen = new Set<string>();
  const todo = [from];
  while (todo.length) {
    const id = todo.pop()!;
    if (id === needle) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    const n = nodes.get(id);
    if (n?.kind === "gate") todo.push(...n.inputs);
  }
  return false;
}

export function connect(p: Policy, source: string, target: string): Policy {
  const r = canConnect(p, source, target);
  if (!r.ok) throw new Error(r.reason);
  return { ...p, nodes: p.nodes.map((n) => (n.id === target && n.kind === "gate" ? { ...n, inputs: [...n.inputs, source] } : n)) };
}

export function disconnect(p: Policy, source: string, target: string): Policy {
  return { ...p, nodes: p.nodes.map((n) => (n.id === target && n.kind === "gate" ? { ...n, inputs: n.inputs.filter((i) => i !== source) } : n)) };
}

/**
 * Removes a node and every connection to it. Gates left with no inputs keep an
 * empty list in the editor (the schema requires ≥ 1, so `toSchemaShape`
 * reports it as an arity issue rather than dropping the gate silently).
 */
export function removeNode(p: Policy, id: string): Policy {
  const layout = p.layout ? Object.fromEntries(Object.entries(p.layout).filter(([k]) => k !== id)) : undefined;
  return { ...p, nodes: p.nodes.filter((n) => n.id !== id).map((n) => (n.kind === "gate" ? { ...n, inputs: n.inputs.filter((i) => i !== id) } : n)), ...(layout ? { layout } : {}) };
}

export function newNodeId(p: Policy, prefix: string): string {
  const used = new Set(p.nodes.map((n) => n.id));
  for (let i = 1; ; i++) if (!used.has(`${prefix}${i}`)) return `${prefix}${i}`;
}

export function addCondition(p: Policy, type: ConditionType, at?: [number, number]): { policy: Policy; id: string } {
  const id = newNodeId(p, "c");
  const condition = structuredClone(CONDITION_META[type].defaults) as Condition;
  return { policy: place({ ...p, nodes: [...p.nodes, { kind: "condition", id, condition }] }, id, at), id };
}

export function addGate(p: Policy, op: GateOp, at?: [number, number]): { policy: Policy; id: string } {
  const id = newNodeId(p, op.toLowerCase());
  return { policy: place({ ...p, nodes: [...p.nodes, { kind: "gate", id, op, inputs: [] as unknown as [string] }] }, id, at), id };
}

function place(p: Policy, id: string, at?: [number, number]): Policy {
  if (!at) {
    const ys = Object.values(p.layout ?? {}).map(([, y]) => y);
    at = [0, (ys.length ? Math.max(...ys) : 0) + 92];
  }
  return { ...p, layout: { ...(p.layout ?? {}), [id]: at } };
}

export function setOutput(p: Policy, id: string): Policy {
  return { ...p, output: id };
}

export function updateCondition(p: Policy, id: string, condition: Condition): Policy {
  return { ...p, nodes: p.nodes.map((n) => (n.id === id && n.kind === "condition" ? { ...n, condition } : n)) };
}

/** Changing a gate to NOT keeps only its first input (a NOT has exactly one). */
export function setGateOp(p: Policy, id: string, op: GateOp): Policy {
  return { ...p, nodes: p.nodes.map((n) => (n.id === id && n.kind === "gate" ? { ...n, op, inputs: (op === "NOT" ? n.inputs.slice(0, 1) : n.inputs) as [string] } : n)) };
}

export function moveNode(p: Policy, id: string, at: [number, number]): Policy {
  return { ...p, layout: { ...(p.layout ?? {}), [id]: [Math.round(at[0]), Math.round(at[1])] } };
}

export function blankPolicy(id: string, name = "Untitled policy"): Policy {
  return {
    format: POLICY_FORMAT,
    id,
    name,
    description: "",
    nodes: [
      { kind: "condition", id: "c1", condition: { type: "signature.valid", params: {} } },
      { kind: "condition", id: "c2", condition: { type: "issuer.trusted", params: {} } },
      { kind: "gate", id: "and1", op: "AND", inputs: ["c1", "c2"] },
    ],
    output: "and1",
    layout: { c1: [0, 0], c2: [0, 128], and1: [240, 64] },
  };
}
