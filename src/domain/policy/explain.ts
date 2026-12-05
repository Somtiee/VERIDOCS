/**
 * Step-by-step evaluation of the policy graph as drawn (before normalization),
 * so each step matches a node on the canvas.
 */
import { describeCondition } from "./conditions";
import { and3, not3, or3, TRI_LABEL, type Tri } from "./logic";
import { conditionKey, nodeMap, topoFrom } from "./parser";
import type { PolicyVariable } from "./normalize";
import type { Policy } from "./schema";

export interface ExplanationStep {
  nodeId: string;
  kind: "condition" | "AND" | "OR" | "NOT";
  value: Tri;
  inputs: { nodeId: string; value: Tri }[];
  text: string;
}

export function evaluateGraph(p: Policy, vars: readonly PolicyVariable[], a: readonly Tri[]): { values: Map<string, Tri>; steps: ExplanationStep[] } {
  const nodes = nodeMap(p);
  const varByKey = new Map(vars.map((v) => [v.key, v.index]));
  const values = new Map<string, Tri>();
  const steps: ExplanationStep[] = [];
  for (const id of topoFrom(p.output, nodes)) {
    const n = nodes.get(id)!;
    if (n.kind === "condition") {
      const v = a[varByKey.get(conditionKey(n.condition)) ?? -1] ?? "U";
      values.set(id, v);
      steps.push({ nodeId: id, kind: "condition", value: v, inputs: [], text: `${describeCondition(n.condition)}: ${TRI_LABEL[v]}.` });
      continue;
    }
    const ins = n.inputs.map((i) => ({ nodeId: i, value: values.get(i) ?? "U" }));
    const xs = ins.map((i) => i.value);
    const v = n.op === "NOT" ? not3(xs[0]) : n.op === "AND" ? and3(xs) : or3(xs);
    values.set(id, v);
    steps.push({ nodeId: id, kind: n.op, value: v, inputs: ins, text: reason(n.op, xs, v) });
  }
  return { values, steps };
}

function reason(op: "AND" | "OR" | "NOT", xs: Tri[], v: Tri): string {
  const list = xs.map((x) => TRI_LABEL[x]).join(", ");
  if (op === "NOT") return `NOT ${TRI_LABEL[xs[0]]} = ${TRI_LABEL[v]}${v === "U" ? " (an unknown input stays unknown)" : ""}.`;
  if (op === "AND") {
    if (v === "F") return `AND of [${list}] = FALSE: at least one input is FALSE.`;
    if (v === "T") return `AND of [${list}] = TRUE: every input is TRUE.`;
    return `AND of [${list}] = UNKNOWN: no input is FALSE, but at least one is UNKNOWN, so the result cannot be TRUE.`;
  }
  if (v === "T") return `OR of [${list}] = TRUE: at least one input is TRUE.`;
  if (v === "F") return `OR of [${list}] = FALSE: every input is FALSE.`;
  return `OR of [${list}] = UNKNOWN: no input is TRUE, but at least one is UNKNOWN.`;
}
