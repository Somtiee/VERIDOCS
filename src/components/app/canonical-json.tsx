"use client";

import { useEffect, useState } from "react";
import { canonicalize } from "@/lib/crypto/canonical";
import { sha256Hex } from "@/lib/crypto/digest";
import { Icon } from "@/components/ui/icons";
import { LiveBadge } from "@/components/ui/preview";
import { useToast } from "@/components/ui/toast";

/** Shows a JSON document and its RFC 8785 → SHA-256 fingerprint computed in the browser. */
export function CanonicalJson({ value, label = "Credential JSON" }: { value: unknown; label?: string }) {
  const [digest, setDigest] = useState<string | null>(null);
  const toast = useToast();
  const json = JSON.stringify(value, null, 2);

  useEffect(() => {
    let live = true;
    void sha256Hex(canonicalize(value)).then((d) => live && setDigest(d));
    return () => {
      live = false;
    };
  }, [value]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(json);
      toast("JSON copied to clipboard");
    } catch {
      toast("Copy failed: clipboard not available", "error");
    }
  }

  return (
    <div className="overflow-hidden rounded-lg border border-border">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface px-4 py-2.5">
        <p className="label-caps">{label}</p>
        <button type="button" onClick={copy} className="inline-flex h-9 items-center gap-1.5 rounded-md px-2.5 text-sm hover:bg-surface-muted">
          <Icon.Copy className="size-4" /> Copy
        </button>
      </div>
      <pre role="region" tabIndex={0} aria-label={label} className="max-h-96 overflow-auto bg-band p-4 font-mono text-[0.75rem] leading-relaxed text-band-fg">
        <code>{json}</code>
      </pre>
      <div className="border-t border-border bg-surface px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="label-caps">Canonical SHA-256 (RFC 8785)</p>
          <LiveBadge />
        </div>
        <p className="mt-1 break-all font-mono text-xs">{digest ?? "computing…"}</p>
      </div>
    </div>
  );
}
