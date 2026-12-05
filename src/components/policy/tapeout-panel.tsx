"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { formatEther, formatUnits, hexToBytes, parseEther } from "viem";
import { readProcessorChoice, serverProcessor, setProcessorChoice, subscribeProcessor } from "@/client/wallet";
import type { PolicyCircuit } from "@/domain/policy/compiler";
import type { PolicyOutcome } from "@/domain/policy/logic";
import { BEM_DECIMALS, explorerAddress, isAddressLike, TRANSISTOR_MINT_FEE, transistorMintValue, XLAYER_EXPLORER } from "@/domain/tapeout/contracts";
import { approveCreationFee, bemStatus, chainErrorMessage, type ChainEvaluation, createProcessor, evaluateOnChain, findTapedOut, mintTransistors, type OnChainCircuit, type ProcessorInfo, readCircuit, readProcessor, tapeoutNetlist, transistorBalance, verifyStoredNetlist } from "@/services/tapeout";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { useWallet } from "@/components/wallet/wallet";
import { PolicyOutcomeBadge } from "./policy-shared";

const okb = (wei: bigint) => `${formatEther(wei)} OKB`;
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const inputCls = "mt-1 h-11 w-full min-w-0 rounded-md border border-border-strong bg-surface-raised px-3 text-base sm:text-sm";

export function OnChainBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-gold/50 bg-surface px-2 py-0.5 font-mono text-[0.68rem] font-medium uppercase tracking-wider text-gold-text">
      <span aria-hidden="true">◆</span> On-chain · X Layer
    </span>
  );
}

function ExtLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="underline decoration-border-strong underline-offset-2 hover:text-brand-text">
      {children}
      <span className="sr-only"> (opens OKLink in a new tab)</span>
    </a>
  );
}

type Pending = { kind: "mint"; amount: bigint } | { kind: "tapeout" } | null;

export function TapeoutPanel({ circuit, inputsPacked, localOutcome, fromCredential }: { circuit: PolicyCircuit; inputsPacked: string; localOutcome: PolicyOutcome; fromCredential: boolean }) {
  const wallet = useWallet();
  const session = wallet.session;
  const toast = useToast();
  const processor = useSyncExternalStore(subscribeProcessor, readProcessorChoice, serverProcessor);
  const [busy, setBusy] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [pickOpen, setPickOpen] = useState(false);
  const [tick, setTick] = useState(0);
  const netHex = Array.from(circuit.netlist, (b) => b.toString(16).padStart(2, "0")).join("");
  const account = session?.account;

  // Async results are stored with the key they were computed for; stale ones are simply not shown.
  const infoKey = `${processor}|${tick}`;
  const [infoRes, setInfoRes] = useState<{ key: string; info?: ProcessorInfo; error?: string } | null>(null);
  const info = infoRes?.key === infoKey ? (infoRes.info ?? null) : null;
  const infoError = infoRes?.key === infoKey ? (infoRes.error ?? null) : null;

  const circuitKey = info ? `${info.address}|${info.block}|${netHex}` : "";
  const [onchainRes, setOnchainRes] = useState<{ key: string; value: OnChainCircuit | null } | null>(null);
  // A circuit taped out from this panel (already re-read and byte-compared). The rescan can miss it
  // for a while if the RPC node it reads from has not seen the new block yet.
  const [taped, setTaped] = useState<{ key: string; value: OnChainCircuit } | null>(null);
  const tapedHere = taped?.key === `${processor.toLowerCase()}|${netHex}` ? taped.value : null;
  const scanned: OnChainCircuit | null | undefined = onchainRes?.key === circuitKey ? onchainRes.value : undefined;
  const onchain: OnChainCircuit | null | undefined = scanned ?? tapedHere ?? scanned;

  const balanceKey = info && account ? `${circuitKey}|${account}|${tick}` : "";
  const [balanceRes, setBalanceRes] = useState<{ key: string; value: bigint } | null>(null);
  const balance = balanceRes?.key === balanceKey ? balanceRes.value : null;

  const evalKey = `${circuitKey}|${inputsPacked}`;
  const [evalRes, setEvalRes] = useState<{ key: string; value: ChainEvaluation } | null>(null);
  const evalResult = evalRes?.key === evalKey ? evalRes.value : null;

  // Processor facts.
  useEffect(() => {
    if (!isAddressLike(processor)) return;
    let live = true;
    readProcessor(processor).then(
      (p) => live && setInfoRes({ key: infoKey, info: p }),
      (e: unknown) => live && setInfoRes({ key: infoKey, error: chainErrorMessage(e) }),
    );
    return () => {
      live = false;
    };
  }, [processor, infoKey]);

  // Is this exact netlist already on the processor?
  useEffect(() => {
    if (!info) return;
    let live = true;
    findTapedOut(info, circuit.netlist, circuit.nIn, circuit.nOut).then(
      (c) => live && setOnchainRes({ key: circuitKey, value: c }),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [info, circuit, circuitKey]);

  // The connected wallet's transistor balance on this processor.
  useEffect(() => {
    if (!info || !account) return;
    let live = true;
    transistorBalance(info, account).then(
      (b) => live && setBalanceRes({ key: balanceKey, value: b }),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [info, account, balanceKey]);

  const needed = BigInt(circuit.gateCount);
  const shortfall = balance !== null && balance < needed ? needed - balance : BigInt(0);

  async function runEval(c: OnChainCircuit) {
    setBusy("eval");
    const key = evalKey;
    try {
      const bytes = inputsPacked ? hexToBytes(`0x${inputsPacked}`) : new Uint8Array();
      const value = await evaluateOnChain(c, bytes);
      setEvalRes({ key, value });
    } catch (e) {
      toast(chainErrorMessage(e), "error");
    } finally {
      setBusy(null);
    }
  }

  async function confirmPending() {
    const p = pending;
    const s = session;
    const inf = info;
    setPending(null);
    if (!p || !s || !inf) return;
    setBusy(p.kind);
    try {
      if (p.kind === "mint") {
        const r = await mintTransistors(s, inf, p.amount);
        toast(`Minted ${p.amount} transistors (tx ${short(r.hash)}).`, "success");
      } else {
        const r = await tapeoutNetlist(s, inf, circuit.netlist, circuit.nIn, circuit.nOut);
        const c = await readCircuit(inf.address, r.id);
        const check = await verifyStoredNetlist(c, circuit.netlist);
        toast(`Taped out as circuit #${r.id}. Stored netlist ${check.identical ? "is byte-identical" : "DIFFERS"} (tx ${short(r.hash)}).`, check.identical ? "success" : "error");
        if (check.identical) setTaped({ key: `${inf.address.toLowerCase()}|${netHex}`, value: c });
      }
      setTick((t) => t + 1);
    } catch (e) {
      toast(chainErrorMessage(e), "error");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-labelledby="tapeout-title" className="rounded-lg border border-border bg-surface-raised p-4 sm:p-5" data-testid="tapeout-panel">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="tapeout-title" className="font-display text-lg font-medium">
          TapeOut on X Layer
        </h2>
        <OnChainBadge />
      </div>
      <p className="mt-1 text-sm text-fg-muted">
        Tape this policy circuit out to a TapeOut processor on X Layer, then evaluate it with the deployed on-chain evaluator and compare it with the local result. Only the policy&apos;s NAND netlist goes on chain, never credential data.
      </p>

      {!isAddressLike(processor) ? (
        <div className="mt-4 rounded-lg border border-dashed border-border-strong p-4">
          <p className="font-medium">No processor selected</p>
          <p className="mt-1 text-sm text-fg-muted">Choose an existing TapeOut processor on X Layer, or create a VERIDOCS processor with your wallet.</p>
          <Button className="mt-3" size="sm" onClick={() => setPickOpen(true)}>
            Choose or create a processor
          </Button>
        </div>
      ) : infoError ? (
        <div className="mt-4" role="alert">
          <p className="text-sm text-state-invalid">{infoError}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => setTick((t) => t + 1)}>
              Retry
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setPickOpen(true)}>
              Change processor
            </Button>
          </div>
        </div>
      ) : !info ? (
        <p role="status" className="mt-4 text-sm text-fg-muted">
          Reading the processor on X Layer…
        </p>
      ) : (
        <div className="mt-4 space-y-4">
          <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            <div className="min-w-0">
              <dt className="label-caps">Processor</dt>
              <dd className="mt-0.5 break-words">
                {info.name} ({info.symbol}) · <ExtLink href={explorerAddress(info.address)}>{short(info.address)}</ExtLink>{" "}
                <button type="button" className="ml-1 inline-flex min-h-6 items-center text-brand-text underline" onClick={() => setPickOpen(true)}>
                  Change
                </button>
              </dd>
            </div>
            <div>
              <dt className="label-caps">Costs on this processor</dt>
              <dd className="mt-0.5">
                Tapeout {okb(info.tapeoutFee)} · transistors {info.mintPrice === BigInt(0) ? "free" : `${okb(info.mintPrice)} each`} + {okb(TRANSISTOR_MINT_FEE)} per mint · plus gas
              </dd>
            </div>
            <div>
              <dt className="label-caps">This circuit needs</dt>
              <dd className="mt-0.5">
                {circuit.gateCount} transistors (one per NAND gate), {circuit.netlist.length} bytes
              </dd>
            </div>
            <div>
              <dt className="label-caps">Your transistors</dt>
              <dd className="mt-0.5" data-testid="transistor-balance">
                {balance === null ? "…" : balance.toString()}
              </dd>
            </div>
          </dl>

          {onchain === undefined ? (
            <p role="status" className="text-sm text-fg-muted">
              Looking for this exact netlist among the processor&apos;s circuits…
            </p>
          ) : onchain ? (
            <div className="rounded-lg border border-border bg-surface p-4" data-testid="onchain-circuit">
              <p className="text-sm">
                <strong>Taped out</strong> as circuit <span className="digest">#{onchain.id.toString()}</span> on {info.name} · owner <ExtLink href={explorerAddress(onchain.owner)}>{short(onchain.owner)}</ExtLink> · {onchain.gateCount} gates on chain
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <Button size="sm" onClick={() => void runEval(onchain)} disabled={busy !== null}>
                  {busy === "eval" ? "Evaluating on X Layer…" : "Evaluate on X Layer"}
                </Button>
                {evalResult ? (
                  <span className="inline-flex flex-wrap items-center gap-2 text-sm" aria-live="polite" data-testid="chain-eval" data-match={String(evalResult.outcome === localOutcome)}>
                    {evalResult.outcome === "INVALID_OUTPUT" ? <span className="text-state-invalid">Invalid output (both rails set)</span> : <PolicyOutcomeBadge outcome={evalResult.outcome} />}
                    <span className={evalResult.outcome === localOutcome ? "text-state-verified" : "text-state-invalid"}>{evalResult.outcome === localOutcome ? "matches the local evaluator" : "DIFFERS from the local evaluator"}</span>
                    <span className="digest text-fg-subtle">
                      outputs {evalResult.outputsHex} · block {evalResult.block.toString()}
                    </span>
                  </span>
                ) : null}
              </div>
              <p className="mt-2 text-xs text-fg-subtle">
                Evaluation is a free read-only call. It sends this policy&apos;s input bits ({fromCredential ? "derived from a synthetic credential's verification" : "what-if values"}) to the public X Layer RPC. The on-chain result is evidence about the policy circuit; it never changes a verification state.
              </p>
            </div>
          ) : (
            <div className="rounded-lg border border-border bg-surface p-4">
              <p className="text-sm">
                <strong>Not taped out</strong> on this processor yet.
              </p>
              {!session ? (
                <p className="mt-2 text-sm text-fg-muted">Connect your wallet on X Layer to tape it out.</p>
              ) : (
                <div className="mt-3 flex flex-wrap gap-2">
                  {shortfall > BigInt(0) ? (
                    <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => setPending({ kind: "mint", amount: shortfall })}>
                      {busy === "mint" ? "Minting…" : `Get ${shortfall} transistors (${okb(transistorMintValue(info.mintPrice, shortfall))})`}
                    </Button>
                  ) : null}
                  <Button size="sm" disabled={busy !== null || balance === null || shortfall > BigInt(0)} onClick={() => setPending({ kind: "tapeout" })}>
                    {busy === "tapeout" ? "Taping out…" : `Tape out (${okb(info.tapeoutFee)})`}
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <Dialog
        open={pending !== null}
        onClose={() => setPending(null)}
        title={pending?.kind === "mint" ? "Get transistors" : "Tape out this policy circuit"}
        footer={
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" onClick={() => setPending(null)}>
              Cancel
            </Button>
            <Button onClick={() => void confirmPending()}>Continue in wallet</Button>
          </div>
        }
      >
        {info && pending?.kind === "mint" ? (
          <ul className="list-disc space-y-1 pl-5 text-sm">
            <li>
              Calls <span className="digest">mint(0, {pending.amount.toString()})</span> on the processor&apos;s transistor contract <span className="digest">{short(info.transistors)}</span>.
            </li>
            <li>Pays {okb(transistorMintValue(info.mintPrice, pending.amount))} ({info.mintPrice === BigInt(0) ? "transistors are free; " : ""}includes the flat {okb(TRANSISTOR_MINT_FEE)} mint fee) plus X Layer gas, from your wallet.</li>
            <li>Your wallet shows the exact transaction; nothing is sent until you approve it there.</li>
          </ul>
        ) : info ? (
          <ul className="list-disc space-y-1 pl-5 text-sm">
            <li>
              Calls <span className="digest">tapeout(netlist, {circuit.nIn}, {circuit.nOut})</span> on {info.name} <span className="digest">{short(info.address)}</span> with {okb(info.tapeoutFee)}, plus gas.
            </li>
            <li>Burns {circuit.gateCount} of your transistors and mints the circuit NFT to your wallet.</li>
            <li>
              The netlist ({circuit.netlist.length} bytes of public policy logic) becomes <strong>public and permanent</strong> on X Layer. It contains no credential data.
            </li>
            <li>Your wallet shows the exact transaction; nothing is sent until you approve it there.</li>
          </ul>
        ) : null}
      </Dialog>

      <ProcessorDialog open={pickOpen} onClose={() => setPickOpen(false)} />
    </section>
  );
}

/** Choose a processor by address, or create one (factory `createCPU`, paid in BEM). */
function ProcessorDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { session } = useWallet();
  const toast = useToast();
  const [addr, setAddr] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "VERIDOCS Policy Circuits", symbol: "VDPC", description: "VERIDOCS credential-verification policies compiled to TAP-02 NAND circuits (synthetic educational demo).", cap: "10000", price: "0" });
  const [bem, setBem] = useState<{ fee: bigint; balance: bigint; allowance: bigint } | null>(null);
  const [created, setCreated] = useState<string | null>(null);
  const account = session?.account;

  useEffect(() => {
    let live = true;
    if (!open || !account) return;
    bemStatus(account).then(
      (s) => live && setBem(s),
      () => live && setBem(null),
    );
    return () => {
      live = false;
    };
  }, [open, account, busy]);

  async function chooseAddress() {
    setErr(null);
    const a = addr.trim();
    if (!isAddressLike(a)) return setErr("Enter a 0x… address of 40 hex characters.");
    setBusy("check");
    try {
      await readProcessor(a);
      setProcessorChoice(a);
      onClose();
    } catch (e) {
      setErr(chainErrorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  async function create() {
    const s = session;
    if (!s || !bem) return;
    setErr(null);
    let cap: bigint;
    let price: bigint;
    try {
      cap = BigInt(form.cap);
      price = parseEther(form.price || "0");
      if (cap < BigInt(1) || cap > BigInt(10_000_000)) throw new Error("cap");
    } catch {
      return setErr("Transistor cap must be a whole number from 1 to 10,000,000, and the price a number of OKB.");
    }
    if (!form.name.trim() || form.name.length > 64 || !/^[A-Za-z0-9]{1,11}$/.test(form.symbol)) return setErr("Use a name up to 64 characters and a symbol of 1–11 letters or digits.");
    try {
      if (bem.allowance < bem.fee) {
        setBusy("approve");
        await approveCreationFee(s, bem.fee);
      }
      setBusy("create");
      const r = await createProcessor(s, { name: form.name.trim(), symbol: form.symbol, description: form.description.slice(0, 280), transistorCap: cap, transistorPrice: price });
      setCreated(r.processor);
      setProcessorChoice(r.processor);
      toast(`Processor created at ${r.processor}.`, "success");
    } catch (e) {
      setErr(chainErrorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Dialog open={open} onClose={onClose} title="TapeOut processor" description="Circuits are taped out to a processor (an ERC-721 contract registered with the TapeOut factory on X Layer).">
      <div className="space-y-6">
        <section aria-labelledby="pick-existing">
          <h3 id="pick-existing" className="font-medium">
            Use an existing processor
          </h3>
          <label className="mt-2 block text-sm" htmlFor="processor-address">
            Processor address
          </label>
          <input id="processor-address" className={inputCls} value={addr} onChange={(e) => setAddr(e.target.value)} placeholder="0x…" spellCheck={false} autoComplete="off" />
          <Button className="mt-2" size="sm" variant="secondary" disabled={busy !== null} onClick={() => void chooseAddress()}>
            {busy === "check" ? "Checking on X Layer…" : "Use this processor"}
          </Button>
        </section>

        <section aria-labelledby="create-new" className="border-t border-border pt-4">
          <h3 id="create-new" className="font-medium">
            Create a VERIDOCS processor
          </h3>
          {created ? (
            <div className="mt-2 rounded-lg border border-border bg-surface p-3 text-sm" role="status">
              <p>
                Created <span className="digest break-all">{created}</span>.
              </p>
              <p className="mt-1 text-fg-muted">
                It is now selected in this browser. To make it the default for every visitor, set <span className="digest">NEXT_PUBLIC_TAPEOUT_PROCESSOR</span> to this address and redeploy.
              </p>
            </div>
          ) : !session ? (
            <p className="mt-2 text-sm text-fg-muted">Connect your wallet on X Layer first.</p>
          ) : (
            <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block text-sm sm:col-span-2">
                Name
                <input className={inputCls} value={form.name} maxLength={64} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </label>
              <label className="block text-sm">
                Symbol
                <input className={inputCls} value={form.symbol} maxLength={11} onChange={(e) => setForm({ ...form, symbol: e.target.value })} />
              </label>
              <label className="block text-sm">
                Transistor cap
                <input className={inputCls} inputMode="numeric" value={form.cap} onChange={(e) => setForm({ ...form, cap: e.target.value })} />
              </label>
              <label className="block text-sm sm:col-span-2">
                Transistor price (OKB each; 0 = free for anyone)
                <input className={inputCls} inputMode="decimal" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
              </label>
              <label className="block text-sm sm:col-span-2">
                Description (public, on chain)
                <textarea className={`${inputCls} h-20 py-2`} maxLength={280} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              </label>
              <p className="text-sm text-fg-muted sm:col-span-2">
                {bem
                  ? `Creation fee ${formatUnits(bem.fee, BEM_DECIMALS)} BEM (you hold ${formatUnits(bem.balance, BEM_DECIMALS)} BEM), plus a little OKB for gas. Your wallet asks you to approve exactly the fee, then to create the processor.`
                  : "Reading the creation fee…"}
              </p>
              <div className="sm:col-span-2">
                <Button size="sm" disabled={busy !== null || !bem || bem.balance < bem.fee} onClick={() => void create()}>
                  {busy === "approve" ? "Approving fee…" : busy === "create" ? "Creating processor…" : "Create processor"}
                </Button>
                {bem && bem.balance < bem.fee ? <p className="mt-2 text-sm text-gold-text">Your wallet needs {formatUnits(bem.fee, BEM_DECIMALS)} BEM on X Layer to create a processor.</p> : null}
              </div>
            </div>
          )}
        </section>
        {err ? (
          <p role="alert" className="text-sm text-state-invalid">
            {err}
          </p>
        ) : null}
        <p className="text-xs text-fg-subtle">
          Factory and costs are read live from X Layer; every transaction is public on <ExtLink href={XLAYER_EXPLORER}>OKLink</ExtLink>.
        </p>
      </div>
    </Dialog>
  );
}
