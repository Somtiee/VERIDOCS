import type { Metadata } from "next";
import { CircuitExplorer } from "@/components/policy/circuit-explorer";
import { AppPageHeader } from "@/components/ui/layout";
import { LiveBadge } from "@/components/ui/preview";

export const metadata: Metadata = { title: "Circuits" };

export default function CircuitsPage() {
  return (
    <div className="space-y-6">
      <AppPageHeader
        title="Circuit explorer"
        description="See a policy as plain text, as a Boolean expression and as the NAND circuit it compiles to, then step through it gate by gate with real or what-if evidence. Local simulation only: no blockchain, tokens or fees."
        actions={<LiveBadge />}
      />
      <CircuitExplorer />
    </div>
  );
}
