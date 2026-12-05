import "fake-indexeddb/auto";
import { openDB } from "idb";
import { describe, expect, it } from "vitest";
import { DB_NAME, DB_VERSION, getOrganization, inventory, listNotifications, listPolicies } from "./db";

const ORG = { id: "urn:uuid:11111111-2222-4333-8444-555555555555", name: "Legacy College (fictional)", domain: "legacy-college.example", kind: "university", createdAt: "2026-01-01T00:00:00Z", synthetic: true };
const POLICY_KEY = "legacy-policy";

describe("IndexedDB migration v4 → v5", () => {
  it("keeps every v4 record unchanged and adds the v5 stores", async () => {
    // Build a v4 database exactly as the v4 code did.
    const v4 = await openDB(DB_NAME, 4, {
      upgrade(d) {
        for (const s of ["organizations", "issuers", "keys", "trust", "wallet", "commitments", "policies"]) d.createObjectStore(s);
        const c = d.createObjectStore("credentials");
        c.createIndex("reference", "reference", { unique: true });
        c.createIndex("dedupeKey", "dedupeKey", { unique: false });
        const l = d.createObjectStore("lifecycle");
        l.createIndex("credentialId", "credentialId", { unique: false });
        const a = d.createObjectStore("activity");
        a.createIndex("at", "at", { unique: false });
      },
    });
    await v4.put("organizations", ORG, ORG.id);
    await v4.put("policies", { marker: "not-a-valid-policy" }, POLICY_KEY);
    v4.close();

    expect(DB_VERSION).toBe(5);
    // Opening through the app's repository triggers the upgrade.
    expect(await getOrganization(ORG.id)).toEqual(ORG);
    const inv = await inventory();
    for (const s of ["statusLists", "notifications", "holderKeys", "holderBindings", "challenges"]) expect(inv[s]).toBe(0);
    expect(inv.organizations).toBe(1);
    // The corrupted legacy policy is reported, never silently "fixed" or dropped.
    const pols = await listPolicies();
    expect(pols.items).toHaveLength(0);
    expect(pols.corrupted.map((c) => c.key)).toEqual([POLICY_KEY]);
    // The new notifications index works.
    expect((await listNotifications()).items).toEqual([]);
  });
});
