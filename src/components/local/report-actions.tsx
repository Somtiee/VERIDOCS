"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icons";
import { useToast } from "@/components/ui/toast";
import { downloadJson } from "@/components/verification/use-scenario-verification";
import { buildJsonReport, fingerprintInputs, renderReportPdf, type JsonReportInputs } from "@/services/reports";
import type { VerificationReport } from "@/services/verify";
import { downloadBytes, errMsg } from "./use-local";

/** Download buttons for PDF + JSON verification reports with a stable result id. */
export function ReportActions({ report, pkgText, documentBytes, label = "" }: { report: VerificationReport; pkgText?: string; documentBytes?: Uint8Array; label?: string }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function go(kind: "json" | "pdf") {
    setBusy(true);
    try {
      const inputs: JsonReportInputs = await fingerprintInputs(pkgText, documentBytes);
      const json = await buildJsonReport(report, inputs);
      const base = `veridocs-report-${json.id.slice(-8)}`;
      if (kind === "json") {
        downloadJson(`${base}.json`, json);
        toast("JSON report downloaded");
      } else {
        const bytes = await renderReportPdf(json);
        downloadBytes(`${base}.pdf`, bytes, "application/pdf");
        toast("PDF report downloaded");
      }
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap gap-2" aria-label={label ? `Downloads for ${label}` : "Report downloads"}>
      <Button variant="secondary" disabled={busy} onClick={() => go("pdf")}>
        <Icon.Report className="size-4" /> Download PDF report
      </Button>
      <Button variant="ghost" disabled={busy} onClick={() => go("json")}>
        Download JSON evidence
      </Button>
    </div>
  );
}
