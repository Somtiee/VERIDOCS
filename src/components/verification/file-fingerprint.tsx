"use client";

import { useId, useState } from "react";
import { sha256Hex } from "@/lib/crypto/digest";
import { Icon } from "@/components/ui/icons";
import { LiveBadge } from "@/components/ui/preview";

const MAX_BYTES = 25 * 1024 * 1024;

interface Result {
  name: string;
  type: string;
  size: number;
  digest: string;
}

/**
 * Computes SHA-256 of a local file with Web Crypto. The file never leaves the
 * device. Optionally compares to an expected fingerprint. Integrity only.
 */
export function FileFingerprint() {
  const inputId = useId();
  const expectId = useId();
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [expected, setExpected] = useState("");
  const [dragging, setDragging] = useState(false);

  async function handle(file: File | undefined) {
    if (!file) return;
    setError(null);
    setResult(null);
    if (file.size > MAX_BYTES) {
      setError(`File is ${(file.size / 1048576).toFixed(1)} MB. The limit is 25 MB.`);
      return;
    }
    setBusy(true);
    try {
      const digest = await sha256Hex(new Uint8Array(await file.arrayBuffer()));
      setResult({ name: file.name, type: file.type || "unknown", size: file.size, digest });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read the file.");
    } finally {
      setBusy(false);
    }
  }

  const normalized = expected.trim().toLowerCase();
  const comparable = /^[0-9a-f]{64}$/.test(normalized);
  const match = result && comparable ? result.digest === normalized : null;

  return (
    <div className="space-y-4">
      <label
        htmlFor={inputId}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void handle(e.dataTransfer.files[0]);
        }}
        className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors ${
          dragging ? "border-brand bg-brand-soft" : "border-border-strong bg-surface-muted/40 hover:bg-surface-muted"
        }`}
      >
        <Icon.Upload className="size-6 text-brand-text" />
        <span className="font-medium">Choose or drop any file</span>
        <span className="text-sm text-fg-muted">Hashed locally with SHA-256 · never uploaded · max 25 MB</span>
        <input id={inputId} type="file" className="sr-only" onChange={(e) => void handle(e.target.files?.[0])} />
      </label>

      <div aria-live="polite" className="space-y-3">
        {busy ? <p className="text-sm text-fg-muted">Computing fingerprint…</p> : null}
        {error ? (
          <p role="alert" className="text-sm text-state-invalid">
            {error}
          </p>
        ) : null}
        {result ? (
          <div className="rounded-xl border border-border bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="min-w-0 truncate font-medium" title={result.name}>
                {result.name}
              </p>
              <LiveBadge />
            </div>
            <p className="mt-1 text-xs text-fg-muted">
              {result.type} · {result.size.toLocaleString()} bytes
            </p>
            <p className="mt-3 label-caps">SHA-256</p>
            <p className="break-all font-mono text-sm" data-testid="file-digest">
              {result.digest}
            </p>
          </div>
        ) : null}
      </div>

      <div>
        <label htmlFor={expectId} className="text-sm font-medium">
          Compare with an expected fingerprint (optional)
        </label>
        <input
          id={expectId}
          value={expected}
          onChange={(e) => setExpected(e.target.value)}
          placeholder="64 hex characters"
          spellCheck={false}
          autoComplete="off"
          className="mt-1 h-11 w-full rounded-lg border border-border-strong bg-surface px-3 font-mono text-sm"
        />
        {expected && !comparable ? <p className="mt-1 text-xs text-fg-muted">Enter exactly 64 hexadecimal characters.</p> : null}
        {match !== null ? (
          <p role="status" className={`mt-2 text-sm font-medium ${match ? "text-state-verified" : "text-state-invalid"}`}>
            {match
              ? "Fingerprints match: the file is byte-for-byte identical to the one that was fingerprinted."
              : "Fingerprints differ: the file is not the one that was fingerprinted."}
          </p>
        ) : null}
      </div>

      <p className="text-xs leading-relaxed text-fg-muted">
        A matching fingerprint shows the bytes are unchanged. It does not show who produced the file or that its
        contents are true; that needs an issuer signature and your trust decision.
      </p>
    </div>
  );
}
