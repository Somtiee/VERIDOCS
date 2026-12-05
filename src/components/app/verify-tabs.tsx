"use client";

import { useState } from "react";
import { PackageVerifier } from "@/components/local/package-verifier";
import { PreviewNotice } from "@/components/ui/preview";
import { Tabs } from "@/components/ui/tabs";
import { FileFingerprint } from "@/components/verification/file-fingerprint";
import { VerificationWorkspace } from "@/components/verification/verification-workspace";
import { JsonVerifier } from "./json-verifier";

export function VerifyTabs() {
  const [tab, setTab] = useState("package");
  return (
    <Tabs
      label="Verification source"
      value={tab}
      onChange={setTab}
      tabs={[
        { id: "package", label: "Signed package" },
        { id: "packages", label: "Teaching scenarios" },
        { id: "json", label: "Paste credential JSON" },
        { id: "file", label: "Fingerprint a file" },
      ]}
    >
      {(v) =>
        v === "package" ? (
          <PackageVerifier />
        ) : v === "packages" ? (
          <div className="space-y-4">
            <PreviewNotice phase="teaching aid">These five scenarios simulate signature, trust and status outcomes to illustrate each state. Use “Signed package” for real verification.</PreviewNotice>
            <VerificationWorkspace mode="app" />
          </div>
        ) : v === "json" ? (
          <JsonVerifier />
        ) : (
          <div className="max-w-2xl rounded-lg border border-border bg-surface-raised p-5">
            <FileFingerprint />
          </div>
        )
      }
    </Tabs>
  );
}
