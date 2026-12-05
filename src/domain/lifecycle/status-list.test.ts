import { describe, expect, it } from "vitest";
import { generateIssuerKeyPair, importPublicJwk, randomUrnUuid } from "@/lib/crypto/keys";
import { freshnessAt, InvalidStatusListError, listedRevocation, parseStatusList, signStatusList, verifyStatusList } from "./status-list";

const NOW = new Date("2026-12-04T10:00:00Z");
const ISSUER = { id: "https://northbridge-institute.example/issuers/demo", name: "Northbridge Institute of Technology (fictional)" };

async function setup() {
  const kp = await generateIssuerKeyPair();
  const pub = (await importPublicJwk(kp.publicJwk)).key;
  const revokedId = randomUrnUuid();
  const sign = (version: number, extra: { now?: Date; ttlMs?: number; revoked?: { credentialId: string; revokedAt: string; reason: string }[] } = {}) =>
    signStatusList({ issuer: ISSUER, keyThumbprint: kp.thumbprint, privateKey: kp.privateKey, version, id: randomUrnUuid(), revoked: extra.revoked ?? [{ credentialId: revokedId, revokedAt: "2026-12-01T00:00:00Z", reason: "Issued in error (demo)" }], now: extra.now ?? NOW, ttlMs: extra.ttlMs });
  return { kp, pub, revokedId, sign, expected: { publicKey: pub, thumbprint: kp.thumbprint } };
}

describe("signed status lists (veridocs-status-list/1)", () => {
  it("a fresh list verifies as current and lists the revoked credential", async () => {
    const s = await setup();
    const list = await s.sign(1);
    const { list: ok, freshness } = await verifyStatusList(list, s.expected, { now: NOW });
    expect(freshness).toBe("current");
    expect(listedRevocation(ok, s.revokedId)?.reason).toMatch(/error/);
    expect(listedRevocation(ok, randomUrnUuid())).toBeUndefined();
  });

  it("a list past nextUpdate is stale, not current", async () => {
    const s = await setup();
    const list = await s.sign(1, { ttlMs: 60_000 });
    const { freshness } = await verifyStatusList(list, s.expected, { now: new Date(NOW.getTime() + 120_000) });
    expect(freshness).toBe("stale");
    expect(freshnessAt(list, new Date(NOW.getTime() + 120_000))).toBe("stale");
  });

  it("tampering (a removed entry) breaks the signature", async () => {
    const s = await setup();
    const list = { ...(await s.sign(1)), revoked: [] };
    await expect(verifyStatusList(list, s.expected, { now: NOW })).rejects.toMatchObject({ code: "SIGNATURE_INVALID" });
  });

  it("a list signed by another key is refused", async () => {
    const s = await setup();
    const other = await setup();
    await expect(verifyStatusList(await other.sign(1), s.expected, { now: NOW })).rejects.toMatchObject({ code: "KEY_MISMATCH" });
  });

  it("rollback to an older version is refused; same version only if identical", async () => {
    const s = await setup();
    const v2 = await s.sign(2);
    const v1 = await s.sign(1);
    await expect(verifyStatusList(v1, s.expected, { now: NOW, previous: { version: 2, id: v2.id } })).rejects.toMatchObject({ code: "ROLLBACK" });
    await expect(verifyStatusList(await s.sign(2), s.expected, { now: NOW, previous: { version: 2, id: v2.id } })).rejects.toMatchObject({ code: "ROLLBACK" });
    await expect(verifyStatusList(v2, s.expected, { now: NOW, previous: { version: 2, id: v2.id } })).resolves.toBeTruthy();
    await expect(verifyStatusList(await s.sign(3), s.expected, { now: NOW, previous: { version: 2, id: v2.id } })).resolves.toBeTruthy();
  });

  it("future-dated lists and duplicate entries are refused", async () => {
    const s = await setup();
    await expect(verifyStatusList(await s.sign(1, { now: new Date(NOW.getTime() + 3600_000) }), s.expected, { now: NOW })).rejects.toMatchObject({ code: "FUTURE_DATED" });
    const id = randomUrnUuid();
    const dup = await s.sign(1, { revoked: [{ credentialId: id, revokedAt: "2026-12-01T00:00:00Z", reason: "a" }, { credentialId: id, revokedAt: "2026-12-02T00:00:00Z", reason: "b" }] });
    await expect(verifyStatusList(dup, s.expected, { now: NOW })).rejects.toMatchObject({ code: "DUPLICATE_ENTRY" });
  });

  it("malformed, oversized and non-JSON input is refused before any crypto", async () => {
    expect(() => parseStatusList("{")).toThrow(InvalidStatusListError);
    expect(() => parseStatusList("x".repeat(1024 * 1024 + 1))).toThrow(/1 MB/);
    const s = await setup();
    const list = await s.sign(1);
    expect(() => parseStatusList(JSON.stringify({ ...list, extra: true }))).toThrow(/veridocs-status-list/);
    expect(() => parseStatusList(JSON.stringify({ ...list, synthetic: false }))).toThrow();
  });
});
