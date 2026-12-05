/**
 * Policy document schema "veridocs-policy/1" (docs/CIRCUIT_SPEC.md §3).
 *
 * A policy is a small directed acyclic graph: condition nodes (circuit
 * inputs), AND / OR / NOT gate nodes, and one output node id. The same shape is
 * drawn by the React Flow editor (edges = gate inputs). Strict: unknown members
 * and unknown operators are rejected. `layout` is presentation only and is
 * excluded from the policy fingerprint.
 */
import { z } from "zod";
import { ConditionSchema } from "./conditions";

export const POLICY_FORMAT = "veridocs-policy/1" as const;

export const POLICY_LIMITS = {
  /** Bytes of policy JSON accepted by the parser. */
  maxBytes: 256 * 1024,
  maxNodes: 128,
  /** Distinct conditions = circuit variables. 3^12 is the largest Kleene table we would ever enumerate. */
  maxConditions: 12,
  maxFanIn: 16,
  /** Longest path (gates) from the output to a condition. */
  maxDepth: 24,
  /** Nodes after expanding shared sub-graphs into a tree (guards exponential blow-up). */
  maxExpandedNodes: 4096,
  /** NAND gates in a compiled policy circuit. */
  maxGates: 20_000,
} as const;

export const NodeIdSchema = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,31}$/);
export const GATE_OPS = ["AND", "OR", "NOT"] as const;
export type GateOp = (typeof GATE_OPS)[number];

export const PolicyNodeSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("condition"), id: NodeIdSchema, condition: ConditionSchema }),
  z.strictObject({ kind: z.literal("gate"), id: NodeIdSchema, op: z.enum(GATE_OPS), inputs: z.array(NodeIdSchema).min(1).max(POLICY_LIMITS.maxFanIn) }),
]);
export type PolicyNode = z.infer<typeof PolicyNodeSchema>;
export type ConditionNode = Extract<PolicyNode, { kind: "condition" }>;
export type GateNode = Extract<PolicyNode, { kind: "gate" }>;

const Coord = z.number().finite().min(-100_000).max(100_000);

export const PolicySchema = z.strictObject({
  format: z.literal(POLICY_FORMAT),
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/),
  name: z.string().trim().min(1).max(120),
  description: z.string().max(600),
  nodes: z.array(PolicyNodeSchema).min(1).max(POLICY_LIMITS.maxNodes),
  output: NodeIdSchema,
  layout: z.record(NodeIdSchema, z.tuple([Coord, Coord])).optional(),
});
export type Policy = z.infer<typeof PolicySchema>;

/** The logically meaningful part of a policy (what the fingerprint covers). */
export function policyCore(p: Policy): Omit<Policy, "layout"> {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { layout, ...core } = p;
  return core;
}
