"use client";
/**
 * Injected wallet access (EIP-1193) with EIP-6963 multi-wallet discovery.
 * VERIDOCS never creates, stores or sees chain keys: the wallet extension signs.
 * Only the chosen wallet's rdns (a public identifier) is remembered in this browser.
 */
import type { EIP1193Provider } from "viem";
import { isAddressLike, XLAYER_CHAIN_ID_HEX, XLAYER_EXPLORER, XLAYER_RPC_URLS } from "@/domain/tapeout/contracts";

export interface WalletInfo {
  uuid: string;
  name: string;
  icon: string;
  rdns: string;
}
export interface DiscoveredWallet {
  info: WalletInfo;
  provider: EIP1193Provider;
}

const WALLET_KEY = "veridocs-wallet-rdns";
const PROCESSOR_KEY = "veridocs-tapeout-processor";

const wallets = new Map<string, DiscoveredWallet>();
const listeners = new Set<() => void>();
let snapshot: DiscoveredWallet[] = [];
let started = false;

function publish() {
  snapshot = [...wallets.values()];
  listeners.forEach((l) => l());
}

/** Starts EIP-6963 discovery once; falls back to a legacy `window.ethereum`. */
export function startDiscovery() {
  if (started || typeof window === "undefined") return;
  started = true;
  window.addEventListener("eip6963:announceProvider", (e: Event) => {
    const d = (e as CustomEvent<DiscoveredWallet>).detail;
    if (!d?.info?.rdns || !d.provider || typeof d.provider.request !== "function") return;
    wallets.set(d.info.rdns, { info: { uuid: String(d.info.uuid), name: String(d.info.name).slice(0, 60), icon: String(d.info.icon), rdns: String(d.info.rdns) }, provider: d.provider });
    publish();
  });
  window.dispatchEvent(new Event("eip6963:requestProvider"));
  // Legacy injection (older wallets, in-app wallet browsers).
  setTimeout(() => {
    const legacy = (window as unknown as { ethereum?: EIP1193Provider }).ethereum;
    if (legacy && typeof legacy.request === "function" && wallets.size === 0) {
      wallets.set("injected", { info: { uuid: "injected", name: "Browser wallet", icon: "", rdns: "injected" }, provider: legacy });
      publish();
    }
  }, 300);
}

export function subscribeWallets(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
export const getWallets = () => snapshot;
const NO_WALLETS: DiscoveredWallet[] = [];
/** Stable empty snapshot for the server and hydration (useSyncExternalStore requires a cached value). */
export const getServerWallets = (): DiscoveredWallet[] => NO_WALLETS;

export function rememberedWallet(): string | null {
  try {
    return localStorage.getItem(WALLET_KEY);
  } catch {
    return null;
  }
}
export function rememberWallet(rdns: string | null) {
  try {
    if (rdns) localStorage.setItem(WALLET_KEY, rdns);
    else localStorage.removeItem(WALLET_KEY);
  } catch {
    /* storage unavailable */
  }
}

/** Ask the wallet to switch to X Layer, adding the network if the wallet does not know it. */
export async function switchToXLayer(provider: EIP1193Provider) {
  try {
    await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: XLAYER_CHAIN_ID_HEX }] });
  } catch (e) {
    const code = (e as { code?: number; data?: { originalError?: { code?: number } } })?.code ?? (e as { data?: { originalError?: { code?: number } } })?.data?.originalError?.code;
    if (code !== 4902) throw e;
    await provider.request({
      method: "wallet_addEthereumChain",
      params: [{ chainId: XLAYER_CHAIN_ID_HEX, chainName: "X Layer Mainnet", nativeCurrency: { name: "OKB", symbol: "OKB", decimals: 18 }, rpcUrls: [...XLAYER_RPC_URLS], blockExplorerUrls: [XLAYER_EXPLORER] }],
    });
  }
}

/* -------------------------------------------------------------- processor preference */

const processorListeners = new Set<() => void>();
/** Build-time default (public, not a secret). */
export const DEFAULT_PROCESSOR = (process.env.NEXT_PUBLIC_TAPEOUT_PROCESSOR ?? "").trim();

export function readProcessorChoice(): string {
  try {
    const v = localStorage.getItem(PROCESSOR_KEY);
    if (v && isAddressLike(v)) return v;
  } catch {
    /* ignore */
  }
  return isAddressLike(DEFAULT_PROCESSOR) ? DEFAULT_PROCESSOR : "";
}
export function setProcessorChoice(a: string | null) {
  try {
    if (a && isAddressLike(a)) localStorage.setItem(PROCESSOR_KEY, a);
    else localStorage.removeItem(PROCESSOR_KEY);
  } catch {
    /* ignore */
  }
  processorListeners.forEach((l) => l());
}
export function subscribeProcessor(cb: () => void) {
  processorListeners.add(cb);
  return () => processorListeners.delete(cb);
}
export const serverProcessor = () => (isAddressLike(DEFAULT_PROCESSOR) ? DEFAULT_PROCESSOR : "");
