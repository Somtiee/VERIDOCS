/**
 * Merkle hash tree exactly as specified by RFC 9162 (Certificate Transparency
 * v2.0) §2.1. Nothing here is a new primitive: SHA-256 comes from Web Crypto,
 * and the tree shape, domain separation, inclusion-proof construction and
 * verification algorithm are the RFC's.
 *
 *   leaf hash      MTH({d0})  = SHA-256(0x00 || d0)
 *   internal node  MTH(D[n])  = SHA-256(0x01 || MTH(D[0:k]) || MTH(D[k:n]))
 *                  where k is the largest power of two smaller than n.
 *
 * The 0x00 / 0x01 prefixes separate leaves from internal nodes, so a pair of
 * child hashes can never be presented as a leaf (second-preimage protection).
 * The RFC's split rule never duplicates the last node, which avoids the
 * "duplicate last leaf gives the same root" ambiguity of some other trees.
 */
import { sha256 } from "@/lib/crypto/digest";
import { bytesEqual, bytesToHex, hexToBytes } from "@/lib/crypto/encoding";

export const LEAF_PREFIX = 0x00;
export const NODE_PREFIX = 0x01;
/** Upper bound for this profile; keeps proofs at most 6 hashes long. */
export const MAX_LEAVES = 64;
export const MAX_PATH_LENGTH = 6;

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

export async function hashLeaf(data: Uint8Array): Promise<Uint8Array> {
  return sha256(concat(Uint8Array.of(LEAF_PREFIX), data));
}

export async function hashNode(left: Uint8Array, right: Uint8Array): Promise<Uint8Array> {
  if (left.length !== 32 || right.length !== 32) throw new Error("Node children must be 32-byte SHA-256 hashes");
  return sha256(concat(Uint8Array.of(NODE_PREFIX), left, right));
}

/** Largest power of two strictly smaller than n (n ≥ 2). */
export function splitPoint(n: number): number {
  let k = 1;
  while (k * 2 < n) k *= 2;
  return k;
}

/** MTH over already-computed leaf hashes. */
export async function rootFromLeafHashes(leafHashes: Uint8Array[]): Promise<Uint8Array> {
  if (leafHashes.length === 0) throw new Error("A commitment needs at least one leaf");
  if (leafHashes.length > MAX_LEAVES) throw new Error(`At most ${MAX_LEAVES} leaves`);
  return mth(leafHashes, 0, leafHashes.length, new Map());
}

/** MTH(D[lo:hi]) with each subtree hashed once per call (memoised by range). */
async function mth(h: Uint8Array[], lo: number, hi: number, memo: Map<string, Uint8Array>): Promise<Uint8Array> {
  if (hi - lo === 1) return h[lo];
  const key = `${lo}:${hi}`;
  const hit = memo.get(key);
  if (hit) return hit;
  const k = lo + splitPoint(hi - lo);
  const out = await hashNode(await mth(h, lo, k, memo), await mth(h, k, hi, memo));
  memo.set(key, out);
  return out;
}

/** RFC 9162 §2.1.3.1 PATH(m, D[n]): sibling hashes from the leaf upwards. */
export async function inclusionPath(index: number, leafHashes: Uint8Array[]): Promise<Uint8Array[]> {
  if (!Number.isInteger(index) || index < 0 || index >= leafHashes.length) throw new Error("Leaf index out of range");
  return path(index, leafHashes, 0, leafHashes.length, new Map());
}

async function path(m: number, h: Uint8Array[], lo: number, hi: number, memo: Map<string, Uint8Array>): Promise<Uint8Array[]> {
  if (hi - lo === 1) return [];
  const k = splitPoint(hi - lo);
  return m < k
    ? [...(await path(m, h, lo, lo + k, memo)), await mth(h, lo + k, hi, memo)]
    : [...(await path(m - k, h, lo + k, hi, memo)), await mth(h, lo, lo + k, memo)];
}

export interface InclusionStep {
  /** The sibling hash supplied in the proof. */
  sibling: string;
  /** Where the sibling sits relative to the running hash. */
  siblingSide: "left" | "right";
  /** Running hash after this step. */
  result: string;
}

export type InclusionFailure = "INDEX_OUT_OF_RANGE" | "PATH_TOO_LONG" | "PATH_TOO_SHORT" | "ROOT_MISMATCH";

export interface InclusionCheck {
  ok: boolean;
  failure?: InclusionFailure;
  leafHash: string;
  computedRoot?: string;
  steps: InclusionStep[];
}

/**
 * RFC 9162 §2.1.3.2 inclusion verification, step for step, with a trace for
 * the proof-inspection screen. `failure` distinguishes a structurally wrong
 * path (wrong length for this tree size / index) from a well-formed path that
 * leads to a different root.
 */
export async function verifyInclusion(index: number, treeSize: number, pathHex: readonly string[], leafHash: Uint8Array, rootHex: string): Promise<InclusionCheck> {
  const leafHex = bytesToHex(leafHash);
  if (!Number.isInteger(index) || !Number.isInteger(treeSize) || index < 0 || index >= treeSize) return { ok: false, failure: "INDEX_OUT_OF_RANGE", leafHash: leafHex, steps: [] };
  let fn = index;
  let sn = treeSize - 1;
  let r = leafHash;
  const steps: InclusionStep[] = [];
  for (const pHex of pathHex) {
    if (sn === 0) return { ok: false, failure: "PATH_TOO_LONG", leafHash: leafHex, steps };
    const p = hexToBytes(pHex);
    if (fn % 2 === 1 || fn === sn) {
      r = await hashNode(p, r);
      steps.push({ sibling: pHex, siblingSide: "left", result: bytesToHex(r) });
      if (fn % 2 === 0) {
        while (fn % 2 === 0 && fn !== 0) {
          fn = Math.floor(fn / 2);
          sn = Math.floor(sn / 2);
        }
      }
    } else {
      r = await hashNode(r, p);
      steps.push({ sibling: pHex, siblingSide: "right", result: bytesToHex(r) });
    }
    fn = Math.floor(fn / 2);
    sn = Math.floor(sn / 2);
  }
  const computedRoot = bytesToHex(r);
  if (sn !== 0) return { ok: false, failure: "PATH_TOO_SHORT", leafHash: leafHex, computedRoot, steps };
  const ok = bytesEqual(r, hexToBytes(rootHex));
  return ok ? { ok, leafHash: leafHex, computedRoot, steps } : { ok, failure: "ROOT_MISMATCH", leafHash: leafHex, computedRoot, steps };
}
