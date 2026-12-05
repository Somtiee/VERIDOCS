"use client";

import { useState } from "react";
import { PackageVerifier } from "@/components/local/package-verifier";
import { Tabs } from "@/components/ui/tabs";
import { FileFingerprint } from "@/components/verification/file-fingerprint";
import { VerificationWorkspace } from "@/components/verification/verification-workspace";

export function PublicVerify() {
  const [tab, setTab] = useState("package");
  return (
    <Tabs
      label="Verification mode"
      value={tab}
      onChange={setTab}
      tabs={[
        { id: "package", label: "Signed package or QR" },
        { id: "file", label: "Your file" },
        { id: "packages", label: "Teaching scenarios" },
      ]}
    >
      {(v) =>
        v === "package" ? (
          <PackageVerifier />
        ) : v === "file" ? (
          <div className="max-w-2xl rounded-lg border border-border bg-surface-raised p-5">
            <FileFingerprint />
          </div>
        ) : (
          <VerificationWorkspace mode="landing" allowEdit />
        )
      }
    </Tabs>
  );
}
