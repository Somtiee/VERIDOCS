import qrcode from "qrcode-generator";
import { qrPayload } from "@/domain/credential/envelope";

/** Scannable QR (SVG) for an opaque credential reference. The payload holds no personal data. */
export function ReferenceQr({ reference, size = 160 }: { reference: string; size?: number }) {
  const payload = qrPayload(reference);
  const qr = qrcode(0, "M");
  qr.addData(payload);
  qr.make();
  const n = qr.getModuleCount();
  const q = 4;
  const cells: string[] = [];
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) cells.push(`M${c + q} ${r + q}h1v1h-1z`);
  return (
    <figure className="inline-flex flex-col items-center gap-2">
      <svg viewBox={`0 0 ${n + q * 2} ${n + q * 2}`} width={size} height={size} role="img" aria-label={`QR code for reference ${reference}`} shapeRendering="crispEdges" className="rounded-md bg-white">
        <path d={cells.join("")} fill="#000" />
      </svg>
      <figcaption className="max-w-[14rem] text-center text-xs text-fg-muted">
        <span className="digest block text-fg">ref {reference}</span>
        Resolves only in a browser that holds this credential&apos;s package.
      </figcaption>
    </figure>
  );
}
