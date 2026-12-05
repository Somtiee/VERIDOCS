import type { Metadata } from "next";
import { VerifyTabs } from "@/components/app/verify-tabs";
import { AppPageHeader } from "@/components/ui/layout";

export const metadata: Metadata = { title: "Verify" };

export default function AppVerifyPage() {
  return (
    <div className="space-y-6">
      <AppPageHeader title="Verify" description="Verify a signed credential package, scan a QR code or resolve a reference. Every check runs in this browser." />
      <VerifyTabs />
    </div>
  );
}
