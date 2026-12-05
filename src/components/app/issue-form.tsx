"use client";

import { useId, useState } from "react";
import { type UnsignedCredential, UnsignedCredentialSchema, VC_V2_CONTEXT, VERIDOCS_CONTEXT, VERIDOCS_PROFILE } from "@/domain/credential/schema";
import { demoIssuers } from "@/data/demo";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { SuccessState } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { CanonicalJson } from "./canonical-json";

const KINDS = ["degree", "diploma", "certificate", "transcript", "course-completion", "micro-credential"] as const;

interface FormState {
  issuer: string;
  holder: string;
  kind: (typeof KINDS)[number];
  title: string;
  level: string;
  fieldOfStudy: string;
  grade: string;
  awardedOn: string;
  validFrom: string;
  validUntil: string;
}

const INITIAL: FormState = {
  issuer: demoIssuers[0].id,
  holder: "",
  kind: "degree",
  title: "",
  level: "",
  fieldOfStudy: "",
  grade: "",
  awardedOn: "",
  validFrom: "",
  validUntil: "",
};

function build(f: FormState): unknown {
  const issuer = demoIssuers.find((i) => i.id === f.issuer);
  return {
    "@context": [VC_V2_CONTEXT, VERIDOCS_CONTEXT],
    id: `urn:uuid:${crypto.randomUUID()}`,
    type: ["VerifiableCredential", "VeridocsEducationalCredential"],
    profile: VERIDOCS_PROFILE,
    issuer: { id: f.issuer, name: `${issuer?.name ?? ""} (fictional)` },
    validFrom: f.validFrom ? `${f.validFrom}T00:00:00Z` : "",
    ...(f.validUntil ? { validUntil: `${f.validUntil}T00:00:00Z` } : {}),
    credentialSubject: {
      id: `urn:uuid:${crypto.randomUUID()}`,
      name: f.holder.trim() ? `${f.holder.trim()} (synthetic)` : "",
      achievement: {
        kind: f.kind,
        title: f.title.trim(),
        ...(f.level.trim() ? { level: f.level.trim() } : {}),
        ...(f.fieldOfStudy.trim() ? { fieldOfStudy: f.fieldOfStudy.trim() } : {}),
        awardedOn: f.awardedOn,
        ...(f.grade.trim() ? { grade: f.grade.trim() } : {}),
      },
    },
    version: 1,
    synthetic: true,
  };
}

const FIELD_FOR_PATH: Record<string, keyof FormState> = {
  "credentialSubject.name": "holder",
  "credentialSubject.achievement.title": "title",
  "credentialSubject.achievement.awardedOn": "awardedOn",
  validFrom: "validFrom",
  validUntil: "validUntil",
};

/** Draft-only issuance form for the landing showcase: schema validation and JSON construction are real; signing happens in /app/issue. */
export function IssueForm() {
  const formId = useId();
  const [f, setF] = useState<FormState>(INITIAL);
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({});
  const [draft, setDraft] = useState<UnsignedCredential | null>(null);
  const toast = useToast();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Partial<Record<keyof FormState, string>> = {};
    if (!f.holder.trim()) errs.holder = "Enter the learner's (fictional) name.";
    if (!f.title.trim()) errs.title = "Enter the award title.";
    if (!f.awardedOn) errs.awardedOn = "Choose the award date.";
    if (!f.validFrom) errs.validFrom = "Choose the date the credential becomes valid.";
    if (f.validUntil && f.validFrom && f.validUntil <= f.validFrom) errs.validUntil = "Must be after the valid-from date.";
    const parsed = UnsignedCredentialSchema.safeParse(build(f));
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = FIELD_FOR_PATH[issue.path.join(".")];
        if (key && !errs[key]) errs[key] = issue.message;
      }
    }
    setErrors(errs);
    if (Object.keys(errs).length > 0 || !parsed.success) {
      setDraft(null);
      const first = Object.keys(errs)[0];
      if (first) document.getElementById(`${formId}-${first}`)?.focus();
      return;
    }
    setDraft(parsed.data);
    toast("Draft validated against veridocs-vc/1");
  }

  const input = (key: keyof FormState, label: string, opts: { type?: string; required?: boolean; hint?: string } = {}) => (
    <div>
      <label htmlFor={`${formId}-${key}`} className="text-sm font-medium">
        {label} {opts.required ? <span className="text-state-invalid" aria-hidden="true">*</span> : null}
      </label>
      <input
        id={`${formId}-${key}`}
        type={opts.type ?? "text"}
        value={f[key]}
        required={opts.required}
        aria-invalid={errors[key] ? true : undefined}
        aria-describedby={errors[key] ? `${formId}-${key}-err` : opts.hint ? `${formId}-${key}-hint` : undefined}
        onChange={(e) => setF((s) => ({ ...s, [key]: e.target.value }))}
        className={`mt-1 h-11 w-full rounded-lg border bg-surface px-3 text-sm ${errors[key] ? "border-state-invalid" : "border-border-strong"}`}
      />
      {errors[key] ? (
        <p id={`${formId}-${key}-err`} className="mt-1 text-sm text-state-invalid">
          {errors[key]}
        </p>
      ) : opts.hint ? (
        <p id={`${formId}-${key}-hint`} className="mt-1 text-xs text-fg-muted">
          {opts.hint}
        </p>
      ) : null}
    </div>
  );

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_1fr]">
      <form noValidate onSubmit={submit} className="space-y-5 rounded-lg border border-border bg-surface p-5 sm:p-6" aria-describedby={`${formId}-note`}>
        <p id={`${formId}-note`} className="text-sm text-fg-muted">
          Use fictional details only. Never enter real names, identity numbers or documents.
        </p>
        <div>
          <label htmlFor={`${formId}-issuer`} className="text-sm font-medium">
            Issuing institution
          </label>
          <select
            id={`${formId}-issuer`}
            value={f.issuer}
            onChange={(e) => setF((s) => ({ ...s, issuer: e.target.value }))}
            className="mt-1 h-11 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm"
          >
            {demoIssuers.filter((i) => i.trust !== "unknown").map((i) => (
              <option key={i.id} value={i.id}>
                {i.name} (fictional)
              </option>
            ))}
          </select>
        </div>
        {input("holder", "Learner name", { required: true, hint: "“(synthetic)” is appended automatically." })}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={`${formId}-kind`} className="text-sm font-medium">
              Credential type
            </label>
            <select
              id={`${formId}-kind`}
              value={f.kind}
              onChange={(e) => setF((s) => ({ ...s, kind: e.target.value as FormState["kind"] }))}
              className="mt-1 h-11 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm capitalize"
            >
              {KINDS.map((k) => (
                <option key={k} value={k}>
                  {k.replace("-", " ")}
                </option>
              ))}
            </select>
          </div>
          {input("level", "Level", { hint: "e.g. Bachelor, Master" })}
        </div>
        {input("title", "Award title", { required: true })}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {input("fieldOfStudy", "Field of study")}
          {input("grade", "Grade")}
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {input("awardedOn", "Awarded on", { type: "date", required: true })}
          {input("validFrom", "Valid from", { type: "date", required: true })}
          {input("validUntil", "Valid until", { type: "date", hint: "Optional" })}
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-border pt-5">
          <Button type="submit">Validate draft</Button>
          <span className="text-xs text-fg-muted">
            This draft form does not sign.{" "}
            <Link href="/app/issue" className="font-medium text-brand-text underline">
              Sign and issue in the app
            </Link>{" "}
            with a key kept in this browser.
          </span>
        </div>
      </form>

      <div className="space-y-4">
        {draft ? (
          <>
            <SuccessState title="Draft is valid">
              The credential passes the veridocs-vc/1 schema. It is <strong>unsigned</strong>: it cannot be verified until it
              is signed in the issuer workspace.
            </SuccessState>
            <CanonicalJson value={draft} label="Unsigned draft" />
          </>
        ) : (
          <div className="flex h-full min-h-64 flex-col items-center justify-center rounded-lg border border-dashed border-border-strong p-8 text-center text-sm text-fg-muted">
            <p className="font-medium text-fg">No draft yet</p>
            <p className="mt-1 max-w-xs">Complete the form and choose “Validate draft” to see the credential JSON and its fingerprint.</p>
          </div>
        )}
      </div>
    </div>
  );
}
