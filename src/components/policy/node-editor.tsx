"use client";

import { useId } from "react";
import { ACCEPTED_PROFILES, ACHIEVEMENT_KINDS, type Condition, CONDITION_META, CONDITION_TYPES, type ConditionType, kindLabel } from "@/domain/policy/conditions";
import { canConnect, connect, disconnect, removeNode, setGateOp, setOutput, updateCondition } from "@/domain/policy/edit";
import { ATTRIBUTE_LABELS } from "@/domain/privacy/disclosure";
import { GATE_OPS, type GateOp, type Policy, type PolicyNode } from "@/domain/policy/schema";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icons";

const field = "mt-1 h-11 w-full min-w-0 rounded-md border border-border-strong bg-surface-raised px-3 text-base sm:text-sm";
const ATTRIBUTE_NAMES = Object.keys(ATTRIBUTE_LABELS);

/** Label for a node in lists and selects. */
export function nodeLabel(n: PolicyNode | undefined): string {
  if (!n) return "(missing)";
  return n.kind === "gate" ? `${n.op} gate (${n.id})` : `${CONDITION_META[n.condition.type].short} (${n.id})`;
}

/** Edits one node: condition type + parameters, or gate operator + inputs. Every change keeps the policy schema-valid where possible. */
export function NodeEditor({ policy, node, onChange, onSelect }: { policy: Policy; node: PolicyNode; onChange: (p: Policy) => void; onSelect: (id: string | null) => void }) {
  const uid = useId();
  const isOutput = policy.output === node.id;
  const byId = new Map(policy.nodes.map((n) => [n.id, n]));
  const candidates = node.kind === "gate" ? policy.nodes.filter((n) => canConnect(policy, n.id, node.id).ok) : [];
  const feeds = policy.nodes.filter((n) => n.kind === "gate" && n.inputs.includes(node.id));

  return (
    <div className="space-y-3">
      {node.kind === "condition" ? (
        <ConditionFields uid={uid} condition={node.condition} onChange={(c) => onChange(updateCondition(policy, node.id, c))} />
      ) : (
        <>
          <label className="block text-sm font-medium" htmlFor={`${uid}-op`}>
            Operator
          </label>
          <select id={`${uid}-op`} className={field} value={node.op} onChange={(e) => onChange(setGateOp(policy, node.id, e.target.value as GateOp))}>
            {GATE_OPS.map((op) => (
              <option key={op} value={op}>
                {op === "AND" ? "AND: all inputs must be TRUE" : op === "OR" ? "OR: any input may be TRUE" : "NOT: inverts one input"}
              </option>
            ))}
          </select>
          <fieldset className="min-w-0">
            <legend className="text-sm font-medium">Inputs ({node.inputs.length})</legend>
            {node.inputs.length === 0 ? <p className="mt-1 text-sm text-state-invalid">No inputs yet.</p> : null}
            <ul className="mt-1 space-y-1">
              {node.inputs.map((i) => (
                <li key={i} className="flex min-h-11 items-center gap-2 rounded-md border border-border bg-surface px-2">
                  <button type="button" className="min-h-10 min-w-0 flex-1 truncate text-left text-sm" onClick={() => onSelect(i)}>
                    {nodeLabel(byId.get(i))}
                  </button>
                  <button type="button" aria-label={`Disconnect ${nodeLabel(byId.get(i))} from ${node.id}`} className="inline-flex size-10 shrink-0 items-center justify-center rounded-md text-fg-muted hover:bg-surface-muted hover:text-state-invalid" onClick={() => onChange(disconnect(policy, i, node.id))}>
                    <Icon.Close className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
            <label className="sr-only" htmlFor={`${uid}-add`}>
              Connect an input to {node.id}
            </label>
            <select
              id={`${uid}-add`}
              className={`${field} border-dashed text-fg-muted`}
              value=""
              disabled={candidates.length === 0}
              onChange={(e) => e.target.value && onChange(connect(policy, e.target.value, node.id))}
            >
              <option value="">{candidates.length ? "+ Connect an input…" : node.op === "NOT" && node.inputs.length ? "A NOT gate takes one input" : "No valid inputs available"}</option>
              {candidates.map((c) => (
                <option key={c.id} value={c.id}>
                  {nodeLabel(c)}
                </option>
              ))}
            </select>
            <p className="mt-1 text-xs text-fg-muted">Only connections that keep the graph acyclic are offered.</p>
          </fieldset>
        </>
      )}

      <p className="text-xs text-fg-muted">
        {isOutput ? "This node is the policy output." : feeds.length ? `Feeds ${feeds.map((f) => f.id).join(", ")}.` : "Not connected to anything yet."}
      </p>
      <div className="flex flex-wrap gap-2">
        {!isOutput ? (
          <Button size="sm" variant="secondary" onClick={() => onChange(setOutput(policy, node.id))}>
            Make output
          </Button>
        ) : null}
        <Button
          size="sm"
          variant="danger"
          onClick={() => {
            onChange(removeNode(policy, node.id));
            onSelect(null);
          }}
        >
          Delete node
        </Button>
      </div>
    </div>
  );
}

function ConditionFields({ uid, condition, onChange }: { uid: string; condition: Condition; onChange: (c: Condition) => void }) {
  const meta = CONDITION_META[condition.type];
  return (
    <div className="space-y-3">
      <div>
        <label className="block text-sm font-medium" htmlFor={`${uid}-type`}>
          Condition
        </label>
        <select id={`${uid}-type`} className={field} value={condition.type} onChange={(e) => onChange(structuredClone(CONDITION_META[e.target.value as ConditionType].defaults))}>
          {(["Cryptographic evidence", "Trust and lifecycle", "Claims"] as const).map((g) => (
            <optgroup key={g} label={g}>
              {CONDITION_TYPES.filter((t) => CONDITION_META[t].group === g).map((t) => (
                <option key={t} value={t}>
                  {CONDITION_META[t].label}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <p className="mt-1 text-xs text-fg-muted">{meta.description}</p>
        <p className="mt-1 text-xs text-fg-subtle">Computed by: {meta.computedBy}</p>
      </div>

      {condition.type === "qualification.required" ? (
        <>
          <fieldset className="min-w-0">
            <legend className="text-sm font-medium">Accepted kinds</legend>
            <div className="mt-1 grid grid-cols-1 gap-x-3 sm:grid-cols-2">
              {ACHIEVEMENT_KINDS.map((k) => {
                const on = condition.params.kinds.includes(k);
                const last = on && condition.params.kinds.length === 1;
                return (
                  <label key={k} className="flex min-h-10 items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="size-4 accent-[var(--brand)]"
                      checked={on}
                      disabled={last}
                      onChange={() => onChange({ ...condition, params: { ...condition.params, kinds: on ? condition.params.kinds.filter((x) => x !== k) : [...condition.params.kinds, k] } })}
                    />
                    {kindLabel(k)}
                  </label>
                );
              })}
            </div>
          </fieldset>
          <div>
            <label className="block text-sm font-medium" htmlFor={`${uid}-levels`}>
              Accepted levels <span className="font-normal text-fg-muted">(optional, comma-separated)</span>
            </label>
            <input
              id={`${uid}-levels`}
              className={field}
              defaultValue={condition.params.levels?.join(", ") ?? ""}
              onBlur={(e) => {
                const levels = e.target.value.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 8).map((s) => s.slice(0, 100));
                const { levels: _old, ...rest } = condition.params;
                void _old;
                onChange({ ...condition, params: levels.length ? { ...rest, levels } : rest });
              }}
            />
          </div>
          <div>
            <label className="block text-sm font-medium" htmlFor={`${uid}-field`}>
              Field contains <span className="font-normal text-fg-muted">(optional)</span>
            </label>
            <input
              id={`${uid}-field`}
              className={field}
              defaultValue={condition.params.fieldContains ?? ""}
              maxLength={100}
              onBlur={(e) => {
                const v = e.target.value.trim();
                const { fieldContains: _old, ...rest } = condition.params;
                void _old;
                onChange({ ...condition, params: v ? { ...rest, fieldContains: v } : rest });
              }}
            />
          </div>
        </>
      ) : null}

      {condition.type === "attribute.disclosed" ? (
        <div>
          <label className="block text-sm font-medium" htmlFor={`${uid}-attr`}>
            Attribute
          </label>
          <select id={`${uid}-attr`} className={field} value={condition.params.name} onChange={(e) => onChange({ ...condition, params: { name: e.target.value } })}>
            {ATTRIBUTE_NAMES.map((n) => (
              <option key={n} value={n}>
                {ATTRIBUTE_LABELS[n]} ({n})
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {condition.type === "credential.version" ? (
        <>
          <fieldset className="min-w-0">
            <legend className="text-sm font-medium">Accepted profiles</legend>
            {ACCEPTED_PROFILES.map((pr) => {
              const on = condition.params.profiles.includes(pr);
              return (
                <label key={pr} className="flex min-h-10 items-center gap-2 font-mono text-sm">
                  <input
                    type="checkbox"
                    className="size-4 accent-[var(--brand)]"
                    checked={on}
                    disabled={on && condition.params.profiles.length === 1}
                    onChange={() => onChange({ ...condition, params: { ...condition.params, profiles: on ? condition.params.profiles.filter((x) => x !== pr) : [...condition.params.profiles, pr] } })}
                  />
                  {pr}
                </label>
              );
            })}
          </fieldset>
          <div>
            <label className="block text-sm font-medium" htmlFor={`${uid}-minv`}>
              Minimum version <span className="font-normal text-fg-muted">(optional)</span>
            </label>
            <input
              id={`${uid}-minv`}
              type="number"
              inputMode="numeric"
              min={1}
              max={1000}
              className={field}
              defaultValue={condition.params.minVersion ?? ""}
              onBlur={(e) => {
                const n = Number.parseInt(e.target.value, 10);
                const { minVersion: _old, ...rest } = condition.params;
                void _old;
                onChange({ ...condition, params: Number.isInteger(n) && n >= 1 && n <= 1000 ? { ...rest, minVersion: n } : rest });
              }}
            />
          </div>
        </>
      ) : null}
    </div>
  );
}
