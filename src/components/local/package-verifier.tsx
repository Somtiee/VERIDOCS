"use client";

import { FILE_LIMITS, readFileBytes, readFileText } from "@/client/read-file";
import { useEffect, useId, useState } from "react";
import { QrScanner } from "./qr-scanner";
import { MalformedPackageError, parsePackage, parseReference } from "@/domain/credential/envelope";
import { base64UrlToBytes } from "@/lib/crypto/encoding";
import { findByReference, type StoredCredential } from "@/repositories/db";
import { listActivity } from "@/services/activity";
import { buildPackage } from "@/services/issuance";
import { recordVerification, verifyCredential, verifyPackage, type VerificationReport } from "@/services/verify";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icons";
import { ErrorState } from "@/components/ui/states";
import { PdfPreview } from "./pdf-preview";
import { ReportPanel } from "./report-panel";
import { SyntheticPicker } from "./synthetic-picker";
import { errMsg } from "./use-local";

/**
 * Verifies a signed package file (optionally against a separately supplied PDF),
 * selects a synthetic PDF held locally, or resolves an opaque QR reference.
 * Reads `#ref=` from the URL on load so QR targets open directly.
 */
export function PackageVerifier() {
  const fileId = useId();
  const pdfId = useId();
  const refId = useId();
  const [pkgText, setPkgText] = useState<string | null>(null);
  const [pkgName, setPkgName] = useState("");
  const [pdf, setPdf] = useState<Uint8Array | null>(null);
  const [pdfName, setPdfName] = useState("");
  const [ref, setRef] = useState("");
  const [report, setReport] = useState<VerificationReport | null>(null);
  const [previewBytes, setPreviewBytes] = useState<Uint8Array | null>(null);
  const [previewName, setPreviewName] = useState<string | null>(null);
  const [timeline, setTimeline] = useState<{ at: string; event: string; detail?: string }[]>([]);
  const [error, setError] = useState<{ title: string; body: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function afterReport(result: VerificationReport, label: string, docBytes?: Uint8Array, docName?: string) {
    setReport(result);
    if (docBytes) {
      setPreviewBytes(docBytes);
      setPreviewName(docName ?? null);
    }
    try {
      await recordVerification(result, label);
    } catch {
      /* ignore */
    }
    if (result.credential?.id) {
      try {
        const log = await listActivity(400);
        const matching = log.items
          .filter((e) => e.refs?.credentialId === result.credential!.id)
          .map((e) => ({ at: e.at, event: labelFor(e.kind), detail: e.summary }));
        setTimeline(matching.reverse());
      } catch {
        /* non-critical */
      }
    } else {
      setTimeline([]);
    }
  }

  async function resolveRef(input: string) {
    setError(null);
    setReport(null);
    const r = parseReference(input);
    if (!r) {
      setError({ title: "Not a VERIDOCS reference", body: "A reference is 22 characters (or a link ending in #ref=…)." });
      return;
    }
    setBusy(true);
    try {
      const stored = await findByReference(r);
      if (!stored) {
        setError({
          title: "Reference not found in this browser",
          body: "QR references are opaque and resolve only where the credential package is available. Ask the holder for the signed package (.veridocs.json) and upload it below.",
        });
        return;
      }
      const pkg = await buildPackage(stored);
      const pkgJson = JSON.stringify(pkg);
      setPkgText(pkgJson);
      setPkgName(`reference ${r}`);
      await afterReport(await verifyPackage(pkg, stored.credential), `reference ${r}`, stored.document, stored.documentFilename ?? undefined);
    } catch (e) {
      setError({ title: "Could not resolve the reference", body: errMsg(e) });
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    const fromHash = parseReference(window.location.hash);
    if (!fromHash) return;
    queueMicrotask(() => {
      setRef(fromHash);
      void resolveRef(fromHash);
    });
    // Mount-only: a reference in the URL fragment is resolved once when the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function verify() {
    setError(null);
    setReport(null);
    if (!pkgText) {
      setError({ title: "Choose a package first", body: "Select a .veridocs.json file." });
      return;
    }
    setBusy(true);
    try {
      const { pkg, rawCredential } = parsePackage(pkgText);
      const effectivePdf = pdf ?? (pkg.document ? base64UrlToBytes(pkg.document.base64) : undefined);
      const result = pdf
        ? await verifyCredential({ rawCredential, document: pdf, embeddedKey: pkg.issuerKey, lifecycle: pkg.lifecycle })
        : await verifyPackage(pkg, rawCredential);
      await afterReport(result, pkg.credential.credentialSubject.achievement.title, effectivePdf, pkg.document?.filename);
    } catch (e) {
      setError(e instanceof MalformedPackageError ? { title: "Malformed package", body: e.message } : { title: "Verification failed to run", body: errMsg(e) });
    } finally {
      setBusy(false);
    }
  }

  async function usePickedCredential(stored: StoredCredential) {
    setError(null);
    setReport(null);
    setBusy(true);
    try {
      const pkg = await buildPackage(stored);
      const pkgJson = JSON.stringify(pkg);
      setPkgText(pkgJson);
      setPkgName(`${stored.credential.credentialSubject.achievement.title} (local)`);
      await afterReport(await verifyPackage(pkg, stored.credential), stored.credential.credentialSubject.achievement.title, stored.document, stored.documentFilename ?? undefined);
    } catch (e) {
      setError({ title: "Could not verify the selected credential", body: errMsg(e) });
    } finally {
      setBusy(false);
    }
  }

  const drop = "flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-border-strong bg-surface px-4 py-5 text-center hover:bg-surface-muted";

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="space-y-4">
        <SyntheticPicker onPick={usePickedCredential} disabled={busy} />
        <label htmlFor={fileId} className={drop}>
          <Icon.Upload className="size-6 text-brand-text" />
          <span className="font-medium">{pkgName || "Choose a signed package (.veridocs.json)"}</span>
          <span className="text-xs text-fg-muted">Read locally, never uploaded · max 15 MB</span>
          <input
            id={fileId}
            type="file"
            accept=".json,application/json"
            className="sr-only"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              try {
                const text = await readFileText(f, FILE_LIMITS.package);
                setError(null);
                setPkgName(f.name);
                setPkgText(text);
              } catch (err) {
                setError({ title: "File not read", body: errMsg(err) });
              }
            }}
          />
        </label>
        <label htmlFor={pdfId} className={drop}>
          <span className="font-medium">{pdfName || "Optional: the PDF you were given"}</span>
          <span className="text-xs text-fg-muted">Checked against the fingerprint inside the signed credential</span>
          <input
            id={pdfId}
            type="file"
            accept="application/pdf,.pdf"
            className="sr-only"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              try {
                const bytes = await readFileBytes(f, FILE_LIMITS.pdf);
                setError(null);
                setPdfName(f.name);
                setPdf(bytes);
              } catch (err) {
                setError({ title: "File not read", body: errMsg(err) });
              }
            }}
          />
        </label>
        <Button size="lg" className="w-full" disabled={busy || !pkgText} onClick={() => void verify()}>
          <Icon.Verify className="size-5" /> {busy ? "Verifying…" : "Verify package"}
        </Button>

        <div className="rounded-lg border border-border bg-surface-raised p-4">
          <h3 className="text-sm font-medium">Or scan / resolve a QR reference</h3>
          <div className="mt-2">
            <QrScanner
              disabled={busy}
              onReference={(r) => {
                setRef(r);
                void resolveRef(r);
              }}
            />
          </div>
          <label htmlFor={refId} className="mt-3 block text-sm font-medium">
            Type a reference
          </label>
          <div className="mt-1 flex gap-2">
            <input
              id={refId}
              value={ref}
              onChange={(e) => setRef(e.target.value)}
              placeholder="22-character reference or verify#ref=… link"
              className="h-11 min-w-0 flex-1 rounded-md border border-border-strong bg-surface-raised px-3 font-mono text-base sm:text-sm"
            />
            <Button variant="secondary" disabled={busy} onClick={() => void resolveRef(ref)}>
              Resolve
            </Button>
          </div>
          <p className="mt-2 text-xs text-fg-muted">References resolve only in a browser that holds the credential (issuer or wallet). They carry no personal data.</p>
        </div>
      </div>

      <div className="space-y-4" aria-live="polite">
        {error ? <ErrorState title={error.title}>{error.body}</ErrorState> : null}
        {previewBytes ? <PdfPreview bytes={previewBytes} filename={previewName ?? undefined} /> : null}
        {report ? <ReportPanel report={report} pkgText={pkgText ?? undefined} documentBytes={previewBytes ?? undefined} timeline={timeline} label={report.credential?.credentialSubject.achievement.title} /> : null}
        {!error && !report && !previewBytes ? (
          <div className="flex min-h-64 flex-col items-center justify-center rounded-lg border border-dashed border-border-strong p-8 text-center text-sm text-fg-muted">
            <p className="font-medium text-fg">Nothing verified yet</p>
            <p className="mt-1 max-w-xs">Every check here is computed in this browser: schema, PDF fingerprint, ECDSA signature, trust registry, signed lifecycle records and validity.</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function labelFor(kind: string) {
  const map: Record<string, string> = {
    "credential-issued": "Issued",
    "credential-revoked": "Revoked",
    "credential-renewed": "Renewed",
    "credential-verified": "Verified",
    "wallet-added": "Added to wallet",
    "wallet-removed": "Removed from wallet",
    "privacypass-committed": "PrivacyPass commitment signed",
    "presentation-created": "PrivacyPass presentation created",
    "presentation-verified": "PrivacyPass presentation verified",
  };
  return map[kind] ?? kind;
}
