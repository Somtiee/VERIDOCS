import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { generateIssuerKeyPair } from "@/lib/crypto/keys";
import { signStatusList } from "@/domain/lifecycle/status-list";
import { __unsafeRawPut, getIssuer, getPrivateKey, getStatusList, getTrust, inventory, listCredentials, listIssuers, listTrust, putStatusList } from "@/repositories/db";
import { listActivity } from "./activity";
import { createBackup, inspectBackup, InvalidBackupError, restoreBackup } from "./backup";
import { snapshot } from "./dashboard";
import { deleteAllLocalData } from "./demo";
import { exportDirectory, importDirectory, InvalidDirectoryError } from "./directory";
import { createIssuer, createOrganization, importIssuerKey, setTrust } from "./issuers";
import { buildPackage, issueCredential, revokeCredential } from "./issuance";
import { runNotificationCheck, DEFAULT_NOTIFICATION_PREFS, notificationHistory } from "./notifications";
import { deleteOrganization, exportOrganization, updateOrganization } from "./organizations";
import { listPolicyChoices, savePolicy } from "./policies";
import { orgScope } from "./scope";
import { exportStatusList, importStatusList, publishStatusList } from "./status-lists";
import { verifyPackage } from "./verify";
import { POLICY_TEMPLATES } from "@/domain/policy/templates";

const NOW = new Date("2026-12-04T10:00:00Z");
const DAY = 86_400_000;

async function org(name: string, domain: string) {
  const o = await createOrganization({ name, domain, kind: "university" }, NOW);
  const issuer = await createIssuer(o, NOW);
  await setTrust(issuer.thumbprint, "trusted", undefined, NOW);
  return { o, issuer };
}

async function issue(thumbprint: string, subject: string, validUntil = "2031-12-02") {
  return issueCredential({
    issuerThumbprint: thumbprint,
    template: "university-degree",
    subjectName: subject,
    values: { title: "BSc Applied Computing", level: "Bachelor", fieldOfStudy: "Computing", grade: "First", awardedOn: "2026-11-01" },
    validUntil,
    now: NOW,
  });
}

const verifyStored = async (id: string, now = NOW) => {
  const c = (await listCredentials()).items.find((x) => x.id === id)!;
  return verifyPackage(await buildPackage(c, false, now), c.credential, { now });
};

beforeEach(async () => {
  await deleteAllLocalData();
});

describe("status lists in verification", () => {
  it("current list: not listed passes with list evidence; listed is REVOKED; stale is INDETERMINATE", async () => {
    const a = await org("Alder University", "alder-university.example");
    const one = await issue(a.issuer.thumbprint, "Ari Moss");
    const two = await issue(a.issuer.thumbprint, "Bea Lind");
    expect((await verifyStored(one.stored.id)).statusEvidence?.source).toBe("none");

    await revokeCredential(two.stored.id, "Issued in error", NOW);
    const list = await publishStatusList(a.issuer.thumbprint, { now: NOW, ttlMs: DAY });
    expect(list.version).toBe(1);
    expect(list.revoked.map((r) => r.credentialId)).toEqual([two.stored.id]);

    const ok = await verifyStored(one.stored.id);
    expect(ok.state).toBe("VERIFIED");
    expect(ok.results.find((r) => r.layer === "status")?.code).toBe("NOT_ON_STATUS_LIST");
    expect(ok.statusEvidence).toMatchObject({ source: "list-current", listVersion: 1 });

    const later = new Date(NOW.getTime() + 2 * DAY);
    const stale = await verifyStored(one.stored.id, later);
    expect(stale.state).toBe("INDETERMINATE");
    expect(stale.results.find((r) => r.layer === "status")?.code).toBe("STATUS_LIST_STALE");

    expect((await publishStatusList(a.issuer.thumbprint, { now: NOW })).version).toBe(2);
  });

  it("a revocation known ONLY from an imported list yields REVOKED; tampered stored list is INVALID evidence, not a pass", async () => {
    const a = await org("Birch College", "birch-college.example");
    const c = await issue(a.issuer.thumbprint, "Cy Rowe");
    const pk = (await getPrivateKey(a.issuer.thumbprint))!;
    const signed = await signStatusList({ issuer: { id: a.issuer.issuerId, name: a.issuer.name }, keyThumbprint: a.issuer.thumbprint, privateKey: pk, version: 7, id: "urn:uuid:aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee", revoked: [{ credentialId: c.stored.id, revokedAt: NOW.toISOString(), reason: "Listed only" }], now: NOW });
    await importStatusList(JSON.stringify(signed), NOW);
    expect((await verifyStored(c.stored.id)).state).toBe("REVOKED");

    // Rollback refused.
    const older = await signStatusList({ issuer: { id: a.issuer.issuerId, name: a.issuer.name }, keyThumbprint: a.issuer.thumbprint, privateKey: pk, version: 3, id: "urn:uuid:aaaaaaaa-bbbb-4ccc-8ddd-ffffffffffff", revoked: [], now: NOW });
    await expect(importStatusList(JSON.stringify(older), NOW)).rejects.toMatchObject({ code: "ROLLBACK" });

    // Corrupt the stored raw list (signature no longer verifies).
    const stored = (await getStatusList(a.issuer.thumbprint))!;
    await putStatusList({ ...stored, raw: { ...(stored.raw as object), revoked: [] } });
    const r = await verifyStored(c.stored.id);
    expect(r.state).toBe("INDETERMINATE");
    expect(r.results.find((x) => x.layer === "status")?.code).toBe("STATUS_LIST_INVALID");
  });

  it("a list for a key not in the directory is refused; export round-trips", async () => {
    const a = await org("Cedar Institute", "cedar-institute.example");
    await publishStatusList(a.issuer.thumbprint, { now: NOW });
    const { json } = await exportStatusList(a.issuer.thumbprint);
    const stranger = await generateIssuerKeyPair();
    const foreign = await signStatusList({ issuer: { id: "https://stranger.example/i", name: "Stranger (fictional)" }, keyThumbprint: stranger.thumbprint, privateKey: stranger.privateKey, version: 1, id: "urn:uuid:aaaaaaaa-bbbb-4ccc-8ddd-000000000000", revoked: [], now: NOW });
    await expect(importStatusList(JSON.stringify(foreign), NOW)).rejects.toMatchObject({ code: "UNKNOWN_ISSUER" });
    await expect(importStatusList(json, NOW)).resolves.toBeTruthy(); // same version, identical list
  });
});

describe("issuer directory import/export", () => {
  it("exports public keys only and imports as UNTRUSTED with duplicate/conflict reporting", async () => {
    const a = await org("Dove University", "dove-university.example");
    await publishStatusList(a.issuer.thumbprint, { now: NOW });
    const { json } = await exportDirectory({ now: NOW });
    expect(json).not.toMatch(/"d"\s*:/);
    const file = JSON.parse(json);
    expect(file.issuers[0].statusList).toBeTruthy();

    await deleteAllLocalData();
    const plan = await importDirectory(json, { now: NOW });
    expect(plan.counts).toEqual({ add: 1, skip: 0, conflict: 0, invalid: 0 });
    expect((await listIssuers()).items).toHaveLength(0); // dry run writes nothing
    await importDirectory(json, { apply: true, now: NOW });
    const trust = (await listTrust()).items;
    expect(trust).toHaveLength(1);
    expect(trust[0].status).toBe("untrusted");
    expect((await getIssuer(a.issuer.thumbprint))?.origin).toBe("imported");
    expect(await getPrivateKey(a.issuer.thumbprint)).toBeNull();
    expect(await getStatusList(a.issuer.thumbprint)).toBeTruthy();

    // Re-import: skipped. Same key under a different issuer id: conflict.
    expect((await importDirectory(json, { now: NOW })).counts.skip).toBe(1);
    const conflicting = structuredClone(file);
    conflicting.issuers[0].issuerId = "https://other-name.example/issuers/x";
    delete conflicting.issuers[0].statusList;
    expect((await importDirectory(JSON.stringify(conflicting), { now: NOW })).counts.conflict).toBe(1);
  });

  it("rejects malformed files, wrong thumbprints, duplicates and non-.example issuers", async () => {
    await expect(importDirectory("{nope", { now: NOW })).rejects.toBeInstanceOf(InvalidDirectoryError);
    await expect(importDirectory(JSON.stringify({ format: "veridocs-issuer-directory/9", issuers: [] }), { now: NOW })).rejects.toBeInstanceOf(InvalidDirectoryError);
    const kp = await generateIssuerKeyPair();
    const entry = { name: "Elm College (fictional)", issuerId: "https://elm-college.example/issuers/1", thumbprint: kp.thumbprint, publicJwk: kp.publicJwk };
    const base = { format: "veridocs-issuer-directory/1", exportedAt: NOW.toISOString(), synthetic: true };
    const dup = await importDirectory(JSON.stringify({ ...base, issuers: [entry, entry] }), { now: NOW });
    expect(dup.counts).toMatchObject({ add: 1, invalid: 1 });
    const other = await generateIssuerKeyPair();
    const wrongTp = await importDirectory(JSON.stringify({ ...base, issuers: [{ ...entry, thumbprint: other.thumbprint }] }), { now: NOW });
    expect(wrongTp.counts.invalid).toBe(1);
    await expect(importDirectory(JSON.stringify({ ...base, issuers: [{ ...entry, issuerId: "https://real-university.edu/i" }] }), { now: NOW })).rejects.toThrow(/example/);
    await expect(importDirectory(JSON.stringify({ ...base, issuers: [{ ...entry, publicJwk: { ...kp.publicJwk, d: "secret" } }] }), { now: NOW })).rejects.toBeInstanceOf(InvalidDirectoryError);
    // A forged status list is rejected but the key itself can still be added (untrusted).
    const forged = await signStatusList({ issuer: { id: entry.issuerId, name: entry.name }, keyThumbprint: kp.thumbprint, privateKey: other.privateKey, version: 1, id: "urn:uuid:aaaaaaaa-bbbb-4ccc-8ddd-111111111111", revoked: [], now: NOW });
    const withList = await importDirectory(JSON.stringify({ ...base, issuers: [{ ...entry, statusList: forged }] }), { now: NOW });
    expect(withList.outcomes[0]).toMatchObject({ action: "add", statusList: "rejected" });
  });
});

describe("organisations, scoping and cascade delete", () => {
  it("scopes credentials, policies and activity per organisation and deletes one organisation completely", async () => {
    const a = await org("Fir University", "fir-university.example");
    const b = await org("Gale College", "gale-college.example");
    const ca = await issue(a.issuer.thumbprint, "Hal Wren");
    await issue(b.issuer.thumbprint, "Ida Pell");
    const tpl = POLICY_TEMPLATES[0];
    await savePolicy({ ...tpl, id: "fir-policy", name: "Fir policy" }, { organizationId: a.o.id, now: NOW });

    const sa = await snapshot({ orgId: a.o.id, now: NOW });
    expect(sa.totals.issued).toBe(1);
    expect((await snapshot({ now: NOW })).totals.issued).toBe(2);
    expect((await listPolicyChoices({ orgId: b.o.id })).items.some((p) => p.id === "fir-policy")).toBe(false);
    expect((await listPolicyChoices({ orgId: a.o.id })).items.some((p) => p.id === "fir-policy")).toBe(true);
    const actA = await listActivity(100, a.o.id);
    expect(actA.items.length).toBeGreaterThan(0);
    const scopeA = await orgScope(a.o.id);
    expect(actA.items.every((e) => scopeA.event(e))).toBe(true);

    const updated = await updateOrganization(a.o.id, { name: "Fir University Renamed", domain: "fir-university.example", kind: "university" }, NOW);
    expect(updated.name).toBe("Fir University Renamed (fictional)");
    await expect(updateOrganization(a.o.id, { name: "Gale College", domain: "x.example", kind: "university" }, NOW)).rejects.toThrow(/already/);

    const exp = await exportOrganization(a.o.id, NOW);
    expect(exp.counts.credentials).toBe(1);
    expect(exp.json).not.toMatch(/"d"\s*:/);
    expect(JSON.parse(exp.json).privateKeysIncluded).toBe(false);

    const removed = await deleteOrganization(a.o.id, NOW);
    expect(removed.credentials).toBe(1);
    expect(removed.keys).toBe(1);
    expect((await listCredentials()).items.map((c) => c.id)).not.toContain(ca.stored.id);
    expect(await getIssuer(a.issuer.thumbprint)).toBeNull();
    expect(await getPrivateKey(a.issuer.thumbprint)).toBeNull();
    expect((await snapshot({ now: NOW })).totals.issued).toBe(1); // the other organisation is untouched
    expect((await listPolicyChoices()).items.some((p) => p.id === "fir-policy")).toBe(false);
  });
});

describe("backup and restore", () => {
  it("round-trips records without private keys; tampering or invalid records reject the whole file", async () => {
    const a = await org("Hazel Institute", "hazel-institute.example");
    const c = await issue(a.issuer.thumbprint, "Jo Pratt");
    await importIssuerKey({ jwk: (await generateIssuerKeyPair()).publicJwk, name: "Outside (fictional)", issuerId: "https://outside.example/i" }, NOW);
    const backup = await createBackup(NOW);
    expect(backup.json).not.toMatch(/"privateKey"|"d"\s*:/);
    expect(backup.counts.credentials).toBe(1);

    // Tampered → rejected before anything is written.
    const tampered = JSON.parse(backup.json);
    tampered.stores.organizations[0][1].name = "Changed (fictional)";
    await expect(inspectBackup(JSON.stringify(tampered))).rejects.toThrow(/Integrity/);
    // Private key store smuggled in → rejected.
    const smuggled = JSON.parse(backup.json);
    smuggled.stores.keys = [];
    await expect(inspectBackup(JSON.stringify(smuggled))).rejects.toBeInstanceOf(InvalidBackupError);

    await deleteAllLocalData();
    const preview = await inspectBackup(backup.json);
    expect(preview.trustedCount).toBe(1);
    // Default: a "trusted" decision from a file is NOT restored as trusted (backups are not signed).
    await restoreBackup(preview, "replace", NOW);
    expect((await getTrust(a.issuer.thumbprint))?.status).toBe("untrusted");
    expect((await verifyStored(c.stored.id)).state).toBe("UNTRUSTED_ISSUER");
    // Explicit choice ("my own backup"): trust is restored.
    await restoreBackup(preview, "replace", NOW, { restoreTrusted: true });
    expect((await listCredentials()).items[0].id).toBe(c.stored.id);
    expect((await listCredentials()).items[0].document).toBeInstanceOf(Uint8Array);
    expect(await getPrivateKey(a.issuer.thumbprint)).toBeNull(); // keys never travel
    expect((await verifyStored(c.stored.id)).state).toBe("VERIFIED"); // public key + trust restored

    // Merge keeps existing records and skips duplicates.
    const merged = await restoreBackup(preview, "merge", NOW);
    expect(merged.written).toBe(0);
  });

  it("a corrupted record in the database is skipped on export, never exported", async () => {
    await org("Ivy College", "ivy-college.example");
    await __unsafeRawPut("credentials", "broken", { nope: true });
    const b = await createBackup(NOW);
    expect(b.skippedCorrupted).toBe(1);
    expect((await inspectBackup(b.json)).counts.credentials).toBe(0);
  });
});

describe("in-app notifications", () => {
  it("creates one upcoming-expiry notice per credential and never duplicates it", async () => {
    const a = await org("Juniper Academy", "juniper-academy.example");
    await issue(a.issuer.thumbprint, "Kai Dunn", new Date(NOW.getTime() + 10 * DAY).toISOString().slice(0, 10));
    await issue(a.issuer.thumbprint, "Lu Park", "2031-01-01");
    const first = await runNotificationCheck(DEFAULT_NOTIFICATION_PREFS, NOW);
    expect(first.created).toBe(1);
    expect((await runNotificationCheck(DEFAULT_NOTIFICATION_PREFS, NOW)).created).toBe(0);
    const h = await notificationHistory();
    expect(h.items[0]).toMatchObject({ kind: "expiry-upcoming", organizationId: a.o.id });
    expect((await runNotificationCheck({ ...DEFAULT_NOTIFICATION_PREFS, enabled: false }, NOW)).created).toBe(0);
    expect((await inventory()).notifications).toBe(1);
  });
});
