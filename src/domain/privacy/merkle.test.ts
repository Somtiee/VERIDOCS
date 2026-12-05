import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { bytesToHex } from "@/lib/crypto/encoding";
import { hashLeaf, hashNode, inclusionPath, rootFromLeafHashes, splitPoint, verifyInclusion } from "./merkle";

/** Independent reference: RFC 9162 MTH written directly against node:crypto. */
const h = (...parts: Buffer[]) => createHash("sha256").update(Buffer.concat(parts)).digest();
function refMth(data: Buffer[]): Buffer {
  if (data.length === 1) return h(Buffer.from([0]), data[0]);
  let k = 1;
  while (k * 2 < data.length) k *= 2;
  return h(Buffer.from([1]), refMth(data.slice(0, k)), refMth(data.slice(k)));
}
const leaves = (n: number) => Array.from({ length: n }, (_, i) => Buffer.from(`leaf-${i}-${"x".repeat(i)}`));

describe("RFC 9162 Merkle tree", () => {
  it("split point is the largest power of two smaller than n", () => {
    expect([2, 3, 4, 5, 8, 9, 64].map(splitPoint)).toEqual([1, 2, 2, 4, 4, 8, 32]);
  });

  it("matches an independent node:crypto implementation for 1..20 leaves", async () => {
    for (let n = 1; n <= 20; n++) {
      const data = leaves(n);
      const ours = await rootFromLeafHashes(await Promise.all(data.map((d) => hashLeaf(new Uint8Array(d)))));
      expect(bytesToHex(ours)).toBe(refMth(data).toString("hex"));
    }
  });

  it("every leaf of every tree size 1..20 has a verifying inclusion proof", async () => {
    for (let n = 1; n <= 20; n++) {
      const lh = await Promise.all(leaves(n).map((d) => hashLeaf(new Uint8Array(d))));
      const root = bytesToHex(await rootFromLeafHashes(lh));
      for (let m = 0; m < n; m++) {
        const path = (await inclusionPath(m, lh)).map(bytesToHex);
        const res = await verifyInclusion(m, n, path, lh[m], root);
        expect(res.ok, `n=${n} m=${m}`).toBe(true);
        expect(res.steps).toHaveLength(path.length);
        expect(res.computedRoot).toBe(root);
      }
    }
  }, 30_000); // 210 proofs of real Web Crypto hashing; generous for loaded CI machines

  it("rejects wrong index, short/long paths, altered siblings and other leaves", async () => {
    const lh = await Promise.all(leaves(7).map((d) => hashLeaf(new Uint8Array(d))));
    const root = bytesToHex(await rootFromLeafHashes(lh));
    const path = (await inclusionPath(3, lh)).map(bytesToHex);
    expect((await verifyInclusion(3, 7, path, lh[3], root)).ok).toBe(true);
    expect((await verifyInclusion(4, 7, path, lh[3], root)).ok).toBe(false);
    expect((await verifyInclusion(7, 7, path, lh[3], root)).failure).toBe("INDEX_OUT_OF_RANGE");
    expect((await verifyInclusion(3, 7, path.slice(0, -1), lh[3], root)).failure).toBe("PATH_TOO_SHORT");
    expect((await verifyInclusion(3, 7, [...path, path[0]], lh[3], root)).failure).toBe("PATH_TOO_LONG");
    const altered = [...path];
    altered[1] = altered[1].replace(/^./, (c) => (c === "0" ? "1" : "0"));
    expect((await verifyInclusion(3, 7, altered, lh[3], root)).failure).toBe("ROOT_MISMATCH");
    expect((await verifyInclusion(3, 7, path, lh[2], root)).failure).toBe("ROOT_MISMATCH");
  });

  it("separates leaves from nodes (0x00 / 0x01 prefixes)", async () => {
    const [a, b] = await Promise.all([hashLeaf(Uint8Array.of(1)), hashLeaf(Uint8Array.of(2))]);
    const node = await hashNode(a, b);
    const concat = new Uint8Array([...a, ...b]);
    // The bytes of two children, presented as a leaf, never give the node hash.
    expect(bytesToHex(await hashLeaf(concat))).not.toBe(bytesToHex(node));
    expect(bytesToHex(await rootFromLeafHashes([a, b]))).toBe(bytesToHex(node));
  });

  it("has no duplicate-last-leaf ambiguity: [a,b,c] and [a,b,c,c] have different roots", async () => {
    const lh = await Promise.all(leaves(3).map((d) => hashLeaf(new Uint8Array(d))));
    const r3 = bytesToHex(await rootFromLeafHashes(lh));
    const r4 = bytesToHex(await rootFromLeafHashes([...lh, lh[2]]));
    expect(r3).not.toBe(r4);
  });

  it("refuses empty trees and trees over 64 leaves", async () => {
    await expect(rootFromLeafHashes([])).rejects.toThrow();
    const lh = await Promise.all(leaves(65).map((d) => hashLeaf(new Uint8Array(d))));
    await expect(rootFromLeafHashes(lh)).rejects.toThrow(/64/);
  });
});
