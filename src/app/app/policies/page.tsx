import type { Metadata } from "next";
import { PolicyLibrary } from "@/components/policy/policy-library";
import { AppPageHeader } from "@/components/ui/layout";
import { LiveBadge } from "@/components/ui/preview";

export const metadata: Metadata = { title: "Policies" };

export default function PoliciesPage() {
  return (
    <div className="space-y-6">
      <AppPageHeader
        title="Policies"
        description="Rules applied after verification, compiled to NAND circuits and evaluated on this device. Policy compliance is reported separately and never changes a verification state."
        actions={<LiveBadge />}
      />
      <PolicyLibrary />
    </div>
  );
}
