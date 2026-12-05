import type { Metadata } from "next";
import { PolicyDemo } from "@/components/policy/policy-demo";
import { AppPageHeader } from "@/components/ui/layout";
import { LiveBadge } from "@/components/ui/preview";

export const metadata: Metadata = { title: "PolicyEngine demo" };

export default function PolicyDemoPage() {
  return (
    <div className="space-y-6">
      <AppPageHeader
        title="PolicyEngine demo"
        description="Issue a synthetic degree, verify it, apply the academic qualification policy, revoke it, and watch the policy outcome change. Every step runs the real engine in this browser."
        actions={<LiveBadge />}
      />
      <PolicyDemo />
    </div>
  );
}
