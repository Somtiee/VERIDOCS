import type { Metadata } from "next";
import { SettingsPanel } from "@/components/app/settings-panel";
import { DataCenter } from "@/components/local/data-center";
import { DataControls } from "@/components/local/data-controls";
import { NotificationSettings } from "@/components/local/notification-settings";
import { AppPageHeader } from "@/components/ui/layout";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <div className="space-y-6">
      <AppPageHeader title="Settings" description="Preferences, keys, backups and local data for this browser. Nothing here is synced anywhere." />
      <SettingsPanel />
      <NotificationSettings />
      <h2 className="pt-2 font-display text-xl font-semibold">Security &amp; Data Center</h2>
      <DataCenter />
      <DataControls />
    </div>
  );
}
