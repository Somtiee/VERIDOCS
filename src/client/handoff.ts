/**
 * One-shot, same-tab handoff of a presentation from the holder screen to the
 * verifier screen (sessionStorage; cleared on read; never leaves the device).
 */
const KEY = "veridocs-pp-handoff";

export function stashPresentation(text: string) {
  try {
    sessionStorage.setItem(KEY, text);
  } catch {
    /* storage unavailable: the user can download and import instead */
  }
}

export function takePresentation(): string | null {
  try {
    const v = sessionStorage.getItem(KEY);
    if (v !== null) sessionStorage.removeItem(KEY);
    return v;
  } catch {
    return null;
  }
}

/**
 * Same-tab handoffs for the PolicyEngine (sessionStorage; cleared on read;
 * never leaves the device): a policy draft to the circuit explorer, or a
 * verifier's evidence to the explorer.
 */
const POLICY_KEY = "veridocs-policy-handoff";

export function stashPolicyHandoff(value: unknown) {
  try {
    sessionStorage.setItem(POLICY_KEY, JSON.stringify(value));
  } catch {
    /* storage unavailable: the user can export and import instead */
  }
}

export function takePolicyHandoff(): unknown {
  try {
    const v = sessionStorage.getItem(POLICY_KEY);
    if (v === null) return null;
    sessionStorage.removeItem(POLICY_KEY);
    return JSON.parse(v);
  } catch {
    return null;
  }
}
