import type { Metadata } from "next";
import { WalletView } from "@/components/local/wallet-view";
import { AppPageHeader } from "@/components/ui/layout";

export const metadata: Metadata = { title: "Wallet" };

export default function WalletPage() {
  return (
    <div className="space-y-6">
      <AppPageHeader title="Wallet" description="Signed credential packages held by the learner in this browser, each re-verified when shown. Not a crypto wallet: no tokens, no funds." />
      <WalletView />
    </div>
  );
}
