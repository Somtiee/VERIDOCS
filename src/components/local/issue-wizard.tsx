"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { TEMPLATES, templateById } from "@/domain/credential/templates";
import type { TemplateId } from "@/domain/credential/schema";
import type { CredentialPackage } from "@/domain/credential/envelope";
import { DuplicateCredentialError, type StoredCredential } from "@/repositories/db";
import { directory } from "@/services/issuers";
import { issueCredential, packageFilename } from "@/services/issuance";
import { addPackageToWallet } from "@/services/wallet";
import { Button, ButtonLink } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Icon } from "@/components/ui/icons";
import { EmptyState, ErrorState, LoadingState, SuccessState } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { Certificate } from "@/components/verification/certificate";
import { downloadJson } from "@/components/verification/use-scenario-verification";
import { ReferenceQr } from "./qr-code";
import { downloadBytes, errMsg, useLocal } from "./use-local";

const input = "mt-1 h-11 w-full rounded-md border border-border-strong bg-surface-raised px-3 text-sm";

/** Real issuance: validated input → PDF → SHA-256 fingerprint → ECDSA P-256 signature → IndexedDB. */
export function IssueWizard() {
  const id = useId();
  const toast = useToast();
  const { data, error, loading } = useLocal(() => directory());
  const [template, setTemplate] = useState<TemplateId>("university-degree");
  const [issuer, setIssuer] = useState("");
  const [values, setValues] = useState<Record<string, string>>({});
  const [holder, setHolder] = useState("");
  const [validUntil, setValidUntil] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ stored: StoredCredential; pkg: CredentialPackage } | null>(null);
  const [dupOpen, setDupOpen] = useState(false);

  if (loading) return <LoadingState label="Loading issuers" />;
  if (error) return <ErrorState title="Local storage is unavailable">{error}</ErrorState>;
  const signers = data!.entries.filter((e) => e.origin === "local");
  if (signers.length === 0)
    return (
      <EmptyState title="No signing keys in this browser" icon={<Icon.Issuers className="size-6" />} action={<ButtonLink href="/app/issuers">Set up an issuer</ButtonLink>}>
        Create a fictional organisation and generate a P-256 key first, or seed the synthetic demo data.
      </EmptyState>
    );
  const issuerTp = issuer || signers[0].thumbprint;
  const t = templateById(template);
  const selected = signers.find((s) => s.thumbprint === issuerTp)!;

  async function submit(allowDuplicate = false) {
    const errs: Record<string, string> = {};
    if (!holder.trim()) errs.holder = "Enter the learner's (fictional) name.";
    for (const f of t.fields) if (f.required && !values[f.key]?.trim()) errs[f.key] = `${f.label} is required.`;
    setErrors(errs);
    if (Object.keys(errs).length) {
      document.getElementById(`${id}-${Object.keys(errs)[0]}`)?.focus();
      return;
    }
    setBusy(true);
    try {
      const r = await issueCredential({ issuerThumbprint: issuerTp, template, subjectName: holder, values, validUntil: validUntil || undefined, allowDuplicate });
      setResult(r);
      setDupOpen(false);
      toast("Credential signed and stored in this browser");
    } catch (e) {
      if (e instanceof DuplicateCredentialError) setDupOpen(true);
      else toast(errMsg(e), "error");
    } finally {
      setBusy(false);
    }
  }

  if (result) {
    const c = result.stored.credential;
    return (
      <div className="space-y-6">
        <SuccessState title="Credential issued and signed">
          Signed with {selected?.name ?? "the issuer"} (P-256 · {result.stored.issuerThumbprint.slice(0, 12)}…). The PDF&apos;s SHA-256 is inside the signed claims.
        </SuccessState>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_auto]">
          <Certificate credential={c} />
          <div className="flex flex-col items-center gap-4 rounded-lg border border-border bg-surface-raised p-5">
            <ReferenceQr reference={result.stored.reference} />
            <div className="grid w-full gap-2">
              <Button onClick={() => downloadJson(packageFilename(result.pkg), result.pkg)}>
                <Icon.Credential className="size-4" /> Download signed package
              </Button>
              <Button variant="secondary" onClick={() => downloadBytes(result.stored.documentFilename ?? "credential.pdf", result.stored.document!, "application/pdf")}>
                Download PDF
              </Button>
              <Button
                variant="secondary"
                onClick={async () => {
                  try {
                    await addPackageToWallet(result.pkg);
                    toast("Added to the local wallet");
                  } catch (e) {
                    toast(errMsg(e), "error");
                  }
                }}
              >
                Add to wallet
              </Button>
              <ButtonLink href="/app/credentials" variant="ghost">View in credentials</ButtonLink>
              <Button variant="ghost" onClick={() => { setResult(null); setValues({}); setHolder(""); }}>Issue another</Button>
            </div>
          </div>
        </div>
        <dl className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-border bg-border text-sm sm:grid-cols-2">
          {[
            ["Credential ID", c.id],
            ["Issued (proof.created)", c.proof.created],
            ["Valid from / until", `${c.validFrom} → ${c.validUntil ?? "no expiry"}`],
            ["Document SHA-256", c.documentFingerprint?.digestHex ?? "—"],
            ["Verification method", c.proof.verificationMethod],
            ["Signature (P1363, base64url)", c.proof.proofValue],
          ].map(([k, v]) => (
            <div key={k} className="bg-surface-raised p-3.5">
              <dt className="label-caps">{k}</dt>
              <dd className="mt-1 digest">{v}</dd>
            </div>
          ))}
        </dl>
      </div>
    );
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      className="space-y-6"
    >
      <fieldset className="min-w-0">
        <legend className="text-sm font-medium">Template</legend>
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {TEMPLATES.map((tp) => (
            <label key={tp.id} className={`flex min-h-16 cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-focus ${template === tp.id ? "border-brand bg-brand-soft/60" : "border-border bg-surface-raised hover:border-border-strong"}`}>
              <input type="radio" name="template" value={tp.id} checked={template === tp.id} onChange={() => { setTemplate(tp.id); setErrors({}); }} className="mt-1 size-4 accent-[var(--brand)]" />
              <span>
                <span className="block text-sm font-medium">{tp.label}</span>
                <span className="block text-xs text-fg-muted">{tp.description}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid grid-cols-1 gap-4 rounded-lg border border-border bg-surface-raised p-5 sm:grid-cols-2">
        <label className="block text-sm font-medium sm:col-span-2">
          Issuer (signing key)
          <select className={input} value={issuerTp} onChange={(e) => setIssuer(e.target.value)}>
            {signers.map((s) => (
              <option key={s.thumbprint} value={s.thumbprint}>
                {s.name} · {s.thumbprint.slice(0, 10)}… · {s.trust}
              </option>
            ))}
          </select>
        </label>
        <div className="sm:col-span-2">
          <label htmlFor={`${id}-holder`} className="text-sm font-medium">
            Holder name <span aria-hidden="true" className="text-state-invalid">*</span>
          </label>
          <input id={`${id}-holder`} value={holder} onChange={(e) => setHolder(e.target.value)} aria-invalid={errors.holder ? true : undefined} aria-describedby={`${id}-holder-hint`} className={input} placeholder="Avery Quill" />
          <p id={`${id}-holder-hint`} className={`mt-1 text-xs ${errors.holder ? "text-state-invalid" : "text-fg-muted"}`}>{errors.holder ?? "Fictional names only. “(synthetic)” is appended automatically."}</p>
        </div>
        {t.fields.map((f) => (
          <div key={`${template}-${f.key}`} className={f.type === "textarea" ? "sm:col-span-2" : ""}>
            <label htmlFor={`${id}-${f.key}`} className="text-sm font-medium">
              {f.label} {f.required ? <span aria-hidden="true" className="text-state-invalid">*</span> : null}
            </label>
            {f.type === "textarea" ? (
              <textarea id={`${id}-${f.key}`} rows={4} value={values[f.key] ?? ""} onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))} aria-invalid={errors[f.key] ? true : undefined} aria-describedby={`${id}-${f.key}-hint`} placeholder={f.placeholder} className="mt-1 w-full rounded-md border border-border-strong bg-surface-raised p-3 text-sm" />
            ) : (
              <input id={`${id}-${f.key}`} type={f.type} value={values[f.key] ?? ""} onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))} aria-invalid={errors[f.key] ? true : undefined} aria-describedby={`${id}-${f.key}-hint`} placeholder={f.placeholder} className={input} />
            )}
            <p id={`${id}-${f.key}-hint`} className={`mt-1 text-xs ${errors[f.key] ? "text-state-invalid" : "text-fg-muted"}`}>{errors[f.key] ?? f.hint ?? ""}</p>
          </div>
        ))}
        <div>
          <label htmlFor={`${id}-validUntil`} className="text-sm font-medium">Valid until</label>
          <input id={`${id}-validUntil`} type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} className={input} />
          <p className="mt-1 text-xs text-fg-muted">{t.validityYears ? `Defaults to ${t.validityYears} year(s) from issue.` : "Optional. Empty means no expiry."}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="lg" disabled={busy}>
          <Icon.Issue className="size-4" /> {busy ? "Signing…" : "Sign & issue"}
        </Button>
        <p className="text-sm text-fg-muted">Renders a watermarked PDF, fingerprints it with SHA-256, signs with ECDSA P-256 and stores everything in this browser.</p>
      </div>

      <Dialog
        open={dupOpen}
        onClose={() => setDupOpen(false)}
        title="This looks like a duplicate"
        description="A credential with the same issuer, holder, template, title and date already exists."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDupOpen(false)} autoFocus>Cancel</Button>
            <Button variant="secondary" onClick={() => void submit(true)}>Issue anyway</Button>
          </div>
        }
      >
        <p className="text-sm text-fg-muted">
          To correct or extend an existing credential, renew it from <Link href="/app/credentials" className="text-brand-text underline">Credentials</Link>: that keeps the version history linked.
        </p>
      </Dialog>
    </form>
  );
}
