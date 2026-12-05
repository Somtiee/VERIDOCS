"use client";

import { useEffect, useMemo } from "react";

/** Embeds a PDF via a blob URL. Shown inline on wide screens, full-screen on mobile via a dialog. */
export function PdfPreview({ bytes, filename, className = "" }: { bytes: Uint8Array; filename?: string; className?: string }) {
  const url = useMemo(() => URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: "application/pdf" })), [bytes]);
  useEffect(() => {
    return () => URL.revokeObjectURL(url);
  }, [url]);
  return (
    <figure className={className}>
      <div className="aspect-[1.4/1] w-full overflow-hidden rounded-lg border border-border bg-surface-raised">
        {url ? (
          <iframe
            src={`${url}#toolbar=1&navpanes=0`}
            title={filename ? `PDF preview: ${filename}` : "PDF preview"}
            className="h-full w-full"
            aria-label={filename ? `Document preview: ${filename}` : "Document preview"}
          />
        ) : null}
      </div>
      <figcaption className="mt-2 digest text-fg-subtle">{filename ?? "document.pdf"} · {Math.round(bytes.byteLength / 1024)} KB</figcaption>
    </figure>
  );
}
