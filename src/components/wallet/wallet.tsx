"use client";

import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { Address, EIP1193Provider } from "viem";
import { type DiscoveredWallet, getServerWallets, getWallets, rememberedWallet, rememberWallet, startDiscovery, subscribeWallets, switchToXLayer } from "@/client/wallet";
import { explorerAddress, XLAYER_CHAIN_ID } from "@/domain/tapeout/contracts";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icons";
import { Menu } from "@/components/ui/menu";

type Status = "restoring" | "disconnected" | "connecting" | "connected";

export interface WalletState {
  status: Status;
  account: Address | null;
  chainId: number | null;
  wallet: DiscoveredWallet | null;
  wallets: DiscoveredWallet[];
  error: string | null;
  connect: (w: DiscoveredWallet) => Promise<void>;
  disconnect: () => void;
  switchChain: () => Promise<void>;
  /** Present only when connected to X Layer. */
  session: { account: Address; provider: EIP1193Provider } | null;
}

const WalletContext = createContext<WalletState | null>(null);

export function useWallet(): WalletState {
  const ctx = useContext(WalletContext);
  if (!ctx) throw new Error("useWallet must be used inside <WalletProvider>");
  return ctx;
}

const shortAddress = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const parseChain = (v: unknown) => (typeof v === "string" ? Number.parseInt(v, 16) : typeof v === "number" ? v : null);
const firstAccount = (v: unknown): Address | null => (Array.isArray(v) && typeof v[0] === "string" && /^0x[0-9a-fA-F]{40}$/.test(v[0]) ? (v[0] as Address) : null);

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const wallets = useSyncExternalStore(subscribeWallets, getWallets, getServerWallets);
  const [status, setStatus] = useState<Status>("restoring");
  const [account, setAccount] = useState<Address | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);
  const [wallet, setWallet] = useState<DiscoveredWallet | null>(null);
  const [error, setError] = useState<string | null>(null);
  const tried = useRef(new Set<string>());

  useEffect(() => startDiscovery(), []);

  // Silent restore: a wallet that already authorised this site answers eth_accounts without a prompt.
  useEffect(() => {
    if (status !== "restoring") return;
    const preferred = rememberedWallet();
    const order = [...wallets].sort((a, b) => Number(b.info.rdns === preferred) - Number(a.info.rdns === preferred));
    let live = true;
    (async () => {
      for (const w of order) {
        if (tried.current.has(w.info.rdns)) continue;
        tried.current.add(w.info.rdns);
        try {
          const acc = firstAccount(await w.provider.request({ method: "eth_accounts" }));
          if (!acc || !live) continue;
          const chain = parseChain(await w.provider.request({ method: "eth_chainId" }));
          if (!live) return;
          setWallet(w);
          setAccount(acc);
          setChainId(chain);
          setStatus("connected");
          return;
        } catch {
          /* try the next wallet */
        }
      }
    })();
    // A wallet this site connected before gets longer to announce itself and answer eth_accounts:
    // with several extensions installed, a 0.9 s window showed the gate on every full page load.
    const t = setTimeout(() => {
      if (live) setStatus((s) => (s === "restoring" ? "disconnected" : s));
    }, preferred ? 4000 : 900);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [wallets, status]);

  // Follow account and network changes made in the wallet.
  useEffect(() => {
    const p = wallet?.provider;
    if (!p?.on) return;
    const onAccounts = (a: unknown) => {
      const acc = firstAccount(a);
      setAccount(acc);
      if (!acc) setStatus("disconnected");
    };
    const onChain = (c: unknown) => setChainId(parseChain(c));
    p.on("accountsChanged", onAccounts as never);
    p.on("chainChanged", onChain as never);
    return () => {
      p.removeListener?.("accountsChanged", onAccounts as never);
      p.removeListener?.("chainChanged", onChain as never);
    };
  }, [wallet]);

  const connect = useCallback(async (w: DiscoveredWallet) => {
    setError(null);
    setStatus("connecting");
    try {
      const acc = firstAccount(await w.provider.request({ method: "eth_requestAccounts" }));
      if (!acc) throw new Error("The wallet returned no account.");
      let chain = parseChain(await w.provider.request({ method: "eth_chainId" }));
      if (chain !== XLAYER_CHAIN_ID) {
        try {
          await switchToXLayer(w.provider);
          chain = parseChain(await w.provider.request({ method: "eth_chainId" }));
        } catch {
          /* stays on the wrong chain; the gate offers the switch again */
        }
      }
      rememberWallet(w.info.rdns);
      setWallet(w);
      setAccount(acc);
      setChainId(chain);
      setStatus("connected");
    } catch (e) {
      const code = (e as { code?: number })?.code;
      setError(code === 4001 ? "You declined the connection in your wallet." : e instanceof Error ? e.message.slice(0, 200) : "The wallet could not connect.");
      setStatus("disconnected");
    }
  }, []);

  const disconnect = useCallback(() => {
    rememberWallet(null);
    setWallet(null);
    setAccount(null);
    setChainId(null);
    setStatus("disconnected");
    // A wallet that already authorised the site would answer eth_accounts again: do not auto-restore.
    getWallets().forEach((w) => tried.current.add(w.info.rdns));
  }, []);

  const switchChain = useCallback(async () => {
    const p = wallet?.provider;
    if (!p) return;
    setError(null);
    try {
      await switchToXLayer(p);
      setChainId(parseChain(await p.request({ method: "eth_chainId" })));
    } catch (e) {
      setError(e instanceof Error ? e.message.slice(0, 200) : "Could not switch network.");
    }
  }, [wallet]);

  const value = useMemo<WalletState>(() => {
    const provider = wallet?.provider;
    const session = status === "connected" && account && provider && chainId === XLAYER_CHAIN_ID ? { account, provider } : null;
    return { status, account, chainId, wallet, wallets, error, connect, disconnect, switchChain, session };
  }, [status, account, chainId, wallet, wallets, error, connect, disconnect, switchChain]);

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

/** The app requires a connected wallet on X Layer. Public pages (/, /docs, /verify) do not. */
export function WalletGate({ children }: { children: React.ReactNode }) {
  const w = useWallet();
  if (w.session) return <>{children}</>;
  const wrongChain = w.status === "connected" && w.chainId !== XLAYER_CHAIN_ID;
  return (
    <div className="grid min-h-dvh place-items-center bg-bg px-4 py-10">
      <main id="main" className="w-full max-w-md rounded-xl border border-border bg-surface-raised p-6 shadow-md sm:p-8" data-testid="wallet-gate">
        <Logo />
        <h1 className="mt-6 font-display text-2xl font-medium">{wrongChain ? "Switch to X Layer" : "Connect your wallet"}</h1>
        <p className="mt-2 text-sm text-fg-muted">
          The VERIDOCS app runs its policy circuits on <strong className="text-fg">TapeOut on X Layer</strong>. Your wallet identifies you and signs only the on-chain actions you approve. Credentials, documents and issuer keys stay in this browser; VERIDOCS never sees your wallet keys.
        </p>

        {w.status === "restoring" ? (
          <p role="status" className="mt-6 text-sm text-fg-muted">
            Looking for a wallet…
          </p>
        ) : wrongChain ? (
          <div className="mt-6 space-y-3">
            <p className="text-sm">
              Connected as <span className="digest">{w.account ? shortAddress(w.account) : ""}</span> on chain {w.chainId ?? "unknown"}.
            </p>
            <Button className="w-full" onClick={() => void w.switchChain()}>
              Switch to X Layer (chain 196)
            </Button>
            <Button variant="ghost" className="w-full" onClick={w.disconnect}>
              Disconnect
            </Button>
          </div>
        ) : w.wallets.length ? (
          <ul className="mt-6 space-y-2" aria-label="Detected wallets">
            {w.wallets.map((x) => (
              <li key={x.info.rdns}>
                <Button variant="secondary" className="w-full justify-start" disabled={w.status === "connecting"} onClick={() => void w.connect(x)}>
                  {x.info.icon.startsWith("data:image/") ? (
                    // eslint-disable-next-line @next/next/no-img-element -- wallet-provided data: URI icon (EIP-6963)
                    <img src={x.info.icon} alt="" width={24} height={24} className="size-6 rounded" />
                  ) : (
                    <Icon.Wallet className="size-5" />
                  )}
                  {w.status === "connecting" ? "Waiting for your wallet…" : `Connect ${x.info.name}`}
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="mt-6 rounded-lg border border-border bg-surface p-4 text-sm" data-testid="no-wallet">
            <p className="font-medium">No browser wallet found.</p>
            <p className="mt-1 text-fg-muted">Install OKX Wallet or MetaMask in this browser, or open this page in your wallet app&apos;s built-in browser, then reload.</p>
          </div>
        )}

        {w.error ? (
          <p role="alert" className="mt-4 text-sm text-state-invalid">
            {w.error}
          </p>
        ) : null}

        <p className="mt-6 text-xs text-fg-subtle">
          Without a wallet you can still <Link href="/verify" className="underline">verify a credential</Link>, read the <Link href="/docs" className="underline">docs</Link> or go back <Link href="/" className="underline">home</Link>.
        </p>
      </main>
    </div>
  );
}

/** Header chip: account, network, explorer link and disconnect. */
export function WalletChip() {
  const w = useWallet();
  if (!w.account) return null;
  const onXLayer = w.chainId === XLAYER_CHAIN_ID;
  return (
    <Menu
      label={`Wallet ${shortAddress(w.account)}`}
      nameFromContent
      align="end"
      triggerClassName="inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-md border border-border bg-surface px-2 text-sm sm:px-3"
      trigger={
        <>
          <Icon.Wallet className="size-5 sm:hidden" />
          <span aria-hidden="true" className={`size-2 rounded-full ${onXLayer ? "bg-state-verified" : "bg-state-expired"}`} />
          <span className="sr-only sm:hidden">Wallet </span>
          <span className="digest sr-only sm:not-sr-only">{shortAddress(w.account)}</span>
          <span className="sr-only">{onXLayer ? "on X Layer" : "on another network"}</span>
        </>
      }
      items={[
        { label: "View on OKLink", description: "X Layer explorer", href: explorerAddress(w.account) },
        { label: "Copy address", onSelect: () => void navigator.clipboard?.writeText(w.account ?? "") },
        { label: "Disconnect", description: "Locks the app until you connect again", onSelect: w.disconnect },
      ]}
    />
  );
}
