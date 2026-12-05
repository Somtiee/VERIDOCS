"use client";

import { BarChart, ProportionBar } from "@/components/ui/chart";
import { STATE_PRESENTATION } from "@/components/verification-state-badge";
import { demoCredentials, demoVerificationSeries } from "@/data/demo";
import { VERIFICATION_STATES } from "@/domain/verification/status";

const STATE_VAR: Record<string, string> = {
  VERIFIED: "var(--state-verified)",
  INVALID: "var(--state-invalid)",
  UNKNOWN: "var(--state-unknown)",
  EXPIRED: "var(--state-expired)",
  REVOKED: "var(--state-revoked)",
  UNTRUSTED_ISSUER: "var(--state-untrusted)",
  INDETERMINATE: "var(--state-indeterminate)",
};

export function VerificationActivityChart() {
  return (
    <BarChart
      title="Verification activity"
      caption="Checks per day, last 14 days · synthetic demo series"
      unit="Checks"
      data={demoVerificationSeries.map((d) => ({ label: d.day, value: d.checks }))}
    />
  );
}

export function StateDistribution() {
  return (
    <ProportionBar
      title="Credential states"
      caption="Across bundled demo credentials · assigned states"
      unit="Credentials"
      data={VERIFICATION_STATES.map((s) => ({
        label: STATE_PRESENTATION[s].label,
        value: demoCredentials.filter((c) => c.demoState === s).length,
        color: STATE_VAR[s],
      }))}
    />
  );
}

/** Compact analytics block used by the landing showcase. */
export function AnalyticsPreview() {
  return (
    <div className="grid grid-cols-1 gap-6 rounded-lg border border-border bg-surface-raised p-5 lg:grid-cols-2">
      <VerificationActivityChart />
      <StateDistribution />
    </div>
  );
}
