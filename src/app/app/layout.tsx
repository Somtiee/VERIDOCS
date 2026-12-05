import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell/app-shell";
import { WalletGate, WalletProvider } from "@/components/wallet/wallet";

export const metadata: Metadata = { title: { default: "App", template: "%s · VERIDOCS App" } };

/** The app requires a wallet connected to X Layer (TapeOut). Public pages stay open. */
export default function AppLayout({ children }: LayoutProps<"/app">) {
  return (
    <WalletProvider>
      <WalletGate>
        <AppShell>{children}</AppShell>
      </WalletGate>
    </WalletProvider>
  );
}
