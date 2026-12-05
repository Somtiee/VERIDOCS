import type { ConditionType } from "@/domain/policy/conditions";
import type { GateOp } from "@/domain/policy/schema";

/** Drag-and-drop payload shared by the palette and the lazily loaded canvas. Kept apart so the palette never pulls in React Flow. */
export const DND_MIME = "application/x-veridocs-policy-node";
export type PaletteItem = { kind: "condition"; type: ConditionType } | { kind: "gate"; op: GateOp };
