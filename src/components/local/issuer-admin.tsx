"use client";

import { FILE_LIMITS, readFileText } from "@/client/read-file";
import { useActiveOrg } from "@/client/active-org";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Icon } from "@/components/ui/icons";
import { Menu } from "@/components/ui/menu";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { downloadJson } from "@/components/verification/use-scenario-verification";
import { seedDemoData } from "@/services/demo";
import { createIssuer, createOrganization, directory, exportIssuerPublicKey, importIssuerKey, setTrust } from "@/services/issuers";
import { hasPrivateKey, listOrganizations, type Organization } from "@/repositories/db";
import { notifyOrgsChanged } from "@/components/app-shell/org-switcher";
import { exportDirectory, type ImportPlan, importDirectory } from "@/services/directory";
import { retireIssuerKey } from "@/services/keys";
import { exportStatusList, importStatusList, publishStatusList, statusListSummaries, type StatusListSummary } from "@/services/status-lists";
import { downloadBytes, errMsg, useLocal } from "./use-local";

const TRUST_STYLE = { trusted: "text-state-verified", untrusted: "text-state-untrusted", suspended: "text-state-revoked" } as const;
const TRUST_LABEL = { trusted: "Trusted", untrusted: "Not trusted", suspended: "Suspended" } as const;
const field = "mt-1 h-11 w-full rounded-md border border-border-strong bg-surface-raised px-3 text-sm";

export function IssuerAdmin() {
  const toast = useToast();
  const orgId = useActiveOrg();
  const { data, error, loading, refresh } = useLocal(async () => {
    const [dir, orgs, lists] = await Promise.all([directory(), listOrganizations(), statusListSummaries()]);
    const withKey = new Set<string>();
    for (const e of dir.entries) if (e.origin === "local" && (await hasPrivateKey(e.thumbprint))) withKey.add(e.thumbprint);
    // Imported keys without an organisation stay visible in every scope (they are the verifier's directory).
    return { dir: orgId ? { ...dir, entries: dir.entries.filter((e) => !e.organizationId || e.organizationId === orgId) } : dir, orgs, lists: new Map(lists.items.map((l) => [l.keyThumbprint, l])), withKey };
  }, [orgId]);
  const [orgOpen, setOrgOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [dirOpen, setDirOpen] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [retire, setRetire] = useState<{ thumbprint: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(label: string, fn: () => Promise<unknown>) {
    setBusy(true);
    try {
      await fn();
      toast(label);
      refresh();
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <LoadingState label="Loading issuer directory" />;
  if (error) return <ErrorState title="Local storage is unavailable">{error}</ErrorState>;
  const entries = data!.dir.entries;
  const orgs = data!.orgs.items;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => setOrgOpen(true)} aria-haspopup="dialog">
          <Icon.Issue className="size-4" /> New organisation
        </Button>
        <Button variant="secondary" onClick={() => setImportOpen(true)} aria-haspopup="dialog">
          Import public key
        </Button>
        <Button variant="secondary" onClick={() => setDirOpen(true)} aria-haspopup="dialog">
          Import directory
        </Button>
        <Button variant="secondary" onClick={() => setListOpen(true)} aria-haspopup="dialog">
          Import status list
        </Button>
        {entries.length ? (
          <Button
            variant="ghost"
            onClick={() =>
              run("Directory exported (public keys only)", async () => {
                const x = await exportDirectory({ thumbprints: entries.map((e) => e.thumbprint) });
                downloadBytes(x.filename, new TextEncoder().encode(x.json), "application/json");
              })
            }
          >
            <Icon.Download className="size-4" /> Export directory
          </Button>
        ) : null}
        {entries.length === 0 ? (
          <Button variant="ghost" disabled={busy} onClick={() => run("Demo organisations, keys and credentials created", () => seedDemoData())}>
            Seed synthetic demo data
          </Button>
        ) : null}
      </div>
      {data!.dir.corrupted ? <ErrorState title="Some local records are corrupted">{data!.dir.corrupted} record(s) failed validation and are ignored.</ErrorState> : null}

      {orgs.length > 0 ? (
        <section aria-labelledby="orgs-title">
          <h2 id="orgs-title" className="font-medium">Organisations</h2>
          <ul className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
            {orgs.map((o) => {
              const keys = entries.filter((e) => e.organizationId === o.id);
              return (
                <li key={o.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface-raised p-4">
                  <div className="min-w-0">
                    <p className="font-medium">{o.name}</p>
                    <p className="digest text-fg-muted">{o.domain} · {o.kind.replace("-", " ")} · {keys.length} key{keys.length === 1 ? "" : "s"}</p>
                  </div>
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => run("New P-256 key generated (not trusted yet)", () => createIssuer(o))}>
                    Generate key
                  </Button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="keys-title">
        <h2 id="keys-title" className="font-medium">Issuer keys and trust registry</h2>
        <p className="mt-1 text-sm text-fg-muted">Keys are never trusted automatically, not even ones generated here. Trust is your explicit decision, stored separately from the keys.</p>
        {entries.length === 0 ? (
          <div className="mt-3">
            <EmptyState title="No issuer keys yet" icon={<Icon.Issuers className="size-6" />}>
              Create a fictional organisation and generate a key, import someone&apos;s public key, or seed the synthetic demo data.
            </EmptyState>
          </div>
        ) : (
          <ul className="mt-3 divide-y divide-border rounded-lg border border-border bg-surface-raised">
            {entries.map((e) => (
              <li key={e.thumbprint} className="flex flex-col gap-3 p-4 md:flex-row md:items-center">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{e.name}</p>
                  <p className="digest text-fg-muted">{e.issuerId}</p>
                  <p className="digest text-fg-subtle">
                    P-256 · {e.thumbprint} · {e.origin === "local" ? (data!.withKey.has(e.thumbprint) ? "private key in this browser (non-extractable)" : `private key deleted${e.retiredAt ? ` ${e.retiredAt.slice(0, 10)}` : ""} — verify only`) : "public key only"}
                  </p>
                  <StatusListLine list={data!.lists.get(e.thumbprint)} />
                </div>
                <span className="flex min-w-0 flex-col md:max-w-56 md:items-end md:text-right">
                  <span className={`text-sm font-semibold ${TRUST_STYLE[e.trust]}`} data-trust={e.trust}>
                    ● {TRUST_LABEL[e.trust]}
                  </span>
                  {e.trustNote ? <span className="text-xs text-fg-muted">{e.trustNote}</span> : null}
                </span>
                <div className="flex gap-2">
                  {e.trust !== "trusted" ? (
                    <Button size="sm" disabled={busy} onClick={() => run(`${e.name} is now trusted`, () => setTrust(e.thumbprint, "trusted", "Trusted by the user"))}>
                      Trust
                    </Button>
                  ) : null}
                  <Menu
                    label={`More actions for ${e.name}`}
                    align="end"
                    triggerClassName="inline-flex size-11 items-center justify-center rounded-md border border-border hover:bg-surface-muted"
                    trigger={<span aria-hidden="true">⋯</span>}
                    items={[
                      { label: "Mark not trusted", disabled: e.trust === "untrusted", onSelect: () => run("Trust removed", () => setTrust(e.thumbprint, "untrusted")) },
                      { label: "Suspend", disabled: e.trust === "suspended", onSelect: () => run("Issuer suspended", () => setTrust(e.thumbprint, "suspended")) },
                      { label: "Export public key (JWK)", description: "Private keys can never be exported", onSelect: async () => downloadJson(`veridocs-public-key-${e.thumbprint.slice(0, 8)}.json`, await exportIssuerPublicKey(e.thumbprint)) },
                      { label: "Copy thumbprint", onSelect: () => void navigator.clipboard?.writeText(e.thumbprint) },
                      ...(data!.withKey.has(e.thumbprint)
                        ? [
                            { label: "Publish status list", description: "Sign the current revocations (valid 7 days)", onSelect: () => run("Signed status list published", () => publishStatusList(e.thumbprint)) },
                            { label: "Delete private key…", description: "Stops issuing; existing credentials still verify", onSelect: () => setRetire({ thumbprint: e.thumbprint, name: e.name }) },
                          ]
                        : []),
                      ...(data!.lists.has(e.thumbprint)
                        ? [
                            {
                              label: "Export status list",
                              description: "Signed JSON for verifiers",
                              onSelect: () =>
                                run("Status list exported", async () => {
                                  const x = await exportStatusList(e.thumbprint);
                                  downloadBytes(x.filename, new TextEncoder().encode(x.json), "application/json");
                                }),
                            },
                          ]
                        : []),
                    ]}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <OrgDialog open={orgOpen} onClose={() => setOrgOpen(false)} onDone={(o) => { setOrgOpen(false); toast(`${o.name} created`); refresh(); notifyOrgsChanged(); }} />
      <DirectoryImportDialog open={dirOpen} onClose={() => setDirOpen(false)} onDone={(n) => { setDirOpen(false); toast(`${n} issuer key(s) imported as not trusted`); refresh(); }} />
      <StatusListImportDialog open={listOpen} onClose={() => setListOpen(false)} onDone={(m) => { setListOpen(false); toast(m); refresh(); }} />
      <Dialog
        open={!!retire}
        onClose={() => setRetire(null)}
        title={retire ? `Delete the private key for ${retire.name}?` : "Delete private key"}
        description="This cannot be undone. The key was never exportable, so no copy exists anywhere else."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setRetire(null)}>Cancel</Button>
            <Button
              variant="danger"
              disabled={busy}
              onClick={() => {
                const t = retire;
                setRetire(null);
                if (t) void run("Private key deleted; public key kept for verification", () => retireIssuerKey(t.thumbprint));
              }}
            >
              Delete private key
            </Button>
          </div>
        }
      >
        <ul className="list-disc space-y-1 pl-5 text-sm text-fg-muted">
          <li>No new credentials, lifecycle records or status lists can be signed with this key.</li>
          <li>The public key stays in the directory, so credentials already issued keep verifying.</li>
          <li>To keep issuing, generate a new key for the organisation (key rotation). Verifiers must import and trust the new key.</li>
        </ul>
      </Dialog>
      <ImportDialog open={importOpen} onClose={() => setImportOpen(false)} onDone={() => { setImportOpen(false); toast("Public key imported as not trusted"); refresh(); }} />
    </div>
  );
}

function OrgDialog({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: (o: Organization) => void }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog open={open} onClose={onClose} title="New fictional organisation" description="Use a fictional name and a reserved .example domain.">
      <form
        className="space-y-4"
        onSubmit={async (ev) => {
          ev.preventDefault();
          const f = new FormData(ev.currentTarget);
          try {
            const o = await createOrganization({ name: String(f.get("name")), domain: String(f.get("domain")), kind: f.get("kind") as Organization["kind"] });
            setError(null);
            onDone(o);
          } catch (e) {
            setError(errMsg(e).includes("example") ? "Use a reserved .example domain, e.g. riverside-college.example" : errMsg(e));
          }
        }}
      >
        <label className="block text-sm font-medium">
          Name
          <input name="name" required className={field} placeholder="Riverside College" />
        </label>
        <label className="block text-sm font-medium">
          Domain
          <input name="domain" required className={`${field} font-mono`} placeholder="riverside-college.example" />
        </label>
        <label className="block text-sm font-medium">
          Type
          <select name="kind" className={field} defaultValue="university">
            <option value="university">University</option>
            <option value="training">Training institution</option>
            <option value="professional-body">Professional association</option>
            <option value="employer">Employer</option>
          </select>
        </label>
        {error ? <p role="alert" className="text-sm text-state-invalid">{error}</p> : null}
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit">Create</Button>
        </div>
      </form>
    </Dialog>
  );
}

function ImportDialog({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog open={open} onClose={onClose} title="Import an issuer public key" description="The key is validated (P-256 curve point, no private material) and added as not trusted.">
      <form
        className="space-y-4"
        onSubmit={async (ev) => {
          ev.preventDefault();
          const f = new FormData(ev.currentTarget);
          try {
            let jwk: unknown;
            try {
              const parsed = JSON.parse(String(f.get("jwk")));
              jwk = parsed.jwk ?? parsed;
            } catch {
              throw new Error("The key is not valid JSON");
            }
            await importIssuerKey({ jwk, name: String(f.get("name")), issuerId: String(f.get("issuerId")) });
            setError(null);
            onDone();
          } catch (e) {
            setError(errMsg(e));
          }
        }}
      >
        <label className="block text-sm font-medium">
          Display name
          <input name="name" required className={field} placeholder="Riverside College (fictional)" />
        </label>
        <label className="block text-sm font-medium">
          Issuer URL
          <input name="issuerId" type="url" required className={`${field} font-mono`} placeholder="https://riverside-college.example/issuers/…" />
        </label>
        <label className="block text-sm font-medium">
          Public key (JWK or exported key file)
          <textarea name="jwk" required rows={5} className="mt-1 w-full rounded-md border border-border-strong bg-surface-raised p-3 font-mono text-xs" placeholder='{"kty":"EC","crv":"P-256","x":"…","y":"…"}' />
        </label>
        {error ? <p role="alert" className="text-sm text-state-invalid">{error}</p> : null}
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit">Import as not trusted</Button>
        </div>
      </form>
    </Dialog>
  );
}

function StatusListLine({ list }: { list?: StatusListSummary }) {
  if (!list) return <p className="mt-1 text-xs text-fg-muted">No signed status list held.</p>;
  const fresh = list.freshness === "current";
  return (
    <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
      <Icon.Clock className={`size-3.5 ${fresh ? "text-state-verified" : "text-state-indeterminate"}`} />
      <span className="font-medium">{fresh ? "Status list current" : "Status list stale"}</span>
      <span className="text-fg-muted">
        v{list.version} · {list.revokedCount} revoked · next update {list.nextUpdate.slice(0, 10)} · {list.source}
      </span>
    </p>
  );
}

function FileField({ id, accept, onText }: { id: string; accept: string; onText: (text: string, name: string) => void }) {
  const toast = useToast();
  return (
    <input
      id={id}
      type="file"
      accept={accept}
      className="mt-1 block w-full min-w-0 text-sm file:mr-3 file:min-h-11 file:rounded-md file:border file:border-border-strong file:bg-surface file:px-3 file:text-sm"
      onChange={async (e) => {
        const f = e.target.files?.[0];
        e.target.value = "";
        if (!f) return;
        try {
          onText(await readFileText(f, FILE_LIMITS.directory), f.name);
        } catch (err) {
          toast(err instanceof Error ? err.message : "Could not read the file", "error");
        }
      }}
    />
  );
}

const ACTION = { add: "Will be added (not trusted)", "skip-existing": "Already present", conflict: "Conflict — skipped", invalid: "Invalid — skipped" } as const;

function DirectoryImportDialog({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: (n: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reset = () => {
    setText(null);
    setPlan(null);
    setError(null);
  };
  const close = () => {
    reset();
    onClose();
  };
  return (
    <Dialog
      open={open}
      onClose={close}
      title="Import an issuer directory"
      description="A veridocs-issuer-directory/1 file. Every key is re-validated; imported issuers are never trusted automatically."
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button
            disabled={!text || !plan || plan.counts.add === 0}
            onClick={async () => {
              if (!text) return;
              try {
                const r = await importDirectory(text, { apply: true });
                reset();
                onDone(r.counts.add);
              } catch (e) {
                setError(errMsg(e));
              }
            }}
          >
            Import {plan?.counts.add ?? 0} key(s)
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <label htmlFor="dir-file" className="block text-sm font-medium">
          Directory file (.json, max 2 MB)
        </label>
        <FileField
          id="dir-file"
          accept=".json,application/json"
          onText={async (t) => {
            setText(t);
            setPlan(null);
            setError(null);
            try {
              setPlan(await importDirectory(t));
            } catch (e) {
              setError(errMsg(e));
            }
          }}
        />
        {error ? <ErrorState title="This file cannot be imported">{error}</ErrorState> : null}
        {plan ? (
          <div className="space-y-2">
            <p className="text-sm">
              {plan.counts.add} to add · {plan.counts.skip} already present · {plan.counts.conflict} conflict(s) · {plan.counts.invalid} invalid
            </p>
            <ul className="max-h-64 divide-y divide-border overflow-y-auto rounded-lg border border-border text-sm">
              {plan.outcomes.map((o, i) => (
                <li key={`${o.thumbprint}-${i}`} className="p-3">
                  <p className="font-medium [overflow-wrap:anywhere]">{o.name}</p>
                  <p className="text-xs text-fg-muted">
                    {ACTION[o.action]}
                    {o.note ? ` · ${o.note}` : ""}
                    {o.action === "add" && o.statusList ? ` · status list ${o.statusList}${o.statusListReason ? `: ${o.statusListReason}` : ""}` : ""}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}

function StatusListImportDialog({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: (message: string) => void }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog
      open={open}
      onClose={() => {
        setError(null);
        onClose();
      }}
      title="Import a signed status list"
      description="A veridocs-status-list/1 file signed by an issuer key already in your directory. Older versions (rollback) and future-dated lists are refused."
    >
      <div className="space-y-4">
        <label htmlFor="list-file" className="block text-sm font-medium">
          Status list file (.json, max 1 MB)
        </label>
        <FileField
          id="list-file"
          accept=".json,application/json"
          onText={async (t) => {
            setError(null);
            try {
              const r = await importStatusList(t);
              onDone(`Status list v${r.summary.version} accepted for ${r.summary.issuerName} (${r.summary.freshness})`);
            } catch (e) {
              setError(errMsg(e));
            }
          }}
        />
        {error ? <ErrorState title="Status list refused">{error}</ErrorState> : null}
      </div>
    </Dialog>
  );
}
