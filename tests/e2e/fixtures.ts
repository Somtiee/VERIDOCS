/**
 * Shared Playwright fixtures. TEST-ONLY.
 *
 * The /app section requires a wallet connected to X Layer. Every test context gets a
 * mock EIP-1193 wallet announced through EIP-6963 ("Test Wallet"): it answers
 * eth_chainId / eth_accounts / eth_requestAccounts / wallet_switchEthereumChain and
 * refuses everything else (it cannot sign or send). Configure it per test with
 * `window.__veridocsWalletMock = { connected, chainId, disabled }` from an init script.
 *
 * X Layer RPC traffic is intercepted and answered with a JSON-RPC error, so tests never
 * depend on (or touch) the live chain. Live chain behaviour is covered by
 * scripts/xlayer-crosscheck.mjs and the recorded fixture in tests/fixtures/xlayer.
 */
import { type BrowserContext, test as base } from "@playwright/test";

export const MOCK_ACCOUNT = "0x00000000000000000000000000000000000000a1";
export const XLAYER_RPC = /^https:\/\/(rpc\.xlayer\.tech|xlayerrpc\.okx\.com)\//;

function walletMock(account: string) {
  type Cfg = { connected?: boolean; chainId?: string; disabled?: boolean };
  const w = window as unknown as { __veridocsWalletMock?: Cfg };
  let state: { connected: boolean; chainId: string } | null = null;
  const st = () => (state ??= { connected: w.__veridocsWalletMock?.connected ?? true, chainId: w.__veridocsWalletMock?.chainId ?? "0xc4" });
  const listeners: Record<string, ((v: unknown) => void)[]> = {};
  const provider = {
    async request({ method, params }: { method: string; params?: unknown[] }) {
      const s = st();
      switch (method) {
        case "eth_chainId":
          return s.chainId;
        case "eth_accounts":
          return s.connected ? [account] : [];
        case "eth_requestAccounts":
          s.connected = true;
          return [account];
        case "wallet_switchEthereumChain":
          s.chainId = (params?.[0] as { chainId: string }).chainId;
          (listeners.chainChanged ?? []).forEach((f) => f(s.chainId));
          return null;
        case "wallet_addEthereumChain":
          return null;
        default:
          throw Object.assign(new Error(`Test wallet cannot ${method}`), { code: 4200 });
      }
    },
    on(ev: string, f: (v: unknown) => void) {
      (listeners[ev] ??= []).push(f);
    },
    removeListener(ev: string, f: (v: unknown) => void) {
      listeners[ev] = (listeners[ev] ?? []).filter((x) => x !== f);
    },
  };
  const info = { uuid: "00000000-0000-4000-8000-0000000000a1", name: "Test Wallet", icon: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E", rdns: "test.veridocs.wallet" };
  const announce = () => {
    if (w.__veridocsWalletMock?.disabled) return;
    window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info, provider }) }));
  };
  window.addEventListener("eip6963:requestProvider", announce);
}

export async function installWalletMock(context: BrowserContext) {
  await context.addInitScript(walletMock, MOCK_ACCOUNT);
  await context.route(XLAYER_RPC, async (route) => {
    const body = route.request().postDataJSON() as { id?: number } | { id?: number }[] | null;
    const err = (id?: number) => ({ jsonrpc: "2.0", id: id ?? 0, error: { code: -32000, message: "X Layer is not reachable in tests" } });
    await route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(Array.isArray(body) ? body.map((b) => err(b.id)) : err(body?.id)) });
  });
}

export const test = base.extend({
  context: async ({ context }, provide) => {
    await installWalletMock(context);
    await provide(context);
  },
});

export { expect } from "@playwright/test";
