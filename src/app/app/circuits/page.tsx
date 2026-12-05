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
        description="See a policy as plain text, as a Boolean expression and as the NAND circuit it compiles to, then step through it gate by gate with real or what-if evidence. Tape it out to TapeOut on X Layer with your wallet and evaluate it with the on-chain evaluator."
        actions={<LiveBadge />}
      />
      <CircuitExplorer />
    </div>
  );
}
