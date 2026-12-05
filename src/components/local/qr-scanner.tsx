"use client";

import { useEffect, useId, useRef, useState } from "react";
import { cameraAvailability, type CameraFailure, classifyCameraError, decodeImageFile, decoderName, decodeVideoFrame, stopStream } from "@/client/qr-decode";
import { classifyQrPayload, type QrPayload as QrClassification } from "@/domain/qr/payload";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Icon } from "@/components/ui/icons";

const FAILURE_TEXT: Record<CameraFailure, { title: string; body: string }> = {
  unsupported: { title: "Camera not available in this browser", body: "Use “Scan an image” or type the reference instead." },
  insecure: { title: "Camera needs a secure page", body: "Browsers allow the camera only on https:// or localhost. Use “Scan an image” or type the reference." },
  denied: { title: "Camera permission was not granted", body: "You can allow the camera in your browser's site settings and try again, or keep going with an image or the typed reference — both work without the camera." },
  "not-found": { title: "No camera found", body: "No camera matched. Try another camera, scan an image, or type the reference." },
  "in-use": { title: "The camera is busy", body: "Another app or tab may be using it. Close it and try again, or scan an image instead." },
  unknown: { title: "The camera could not start", body: "Scan an image or type the reference instead." },
};

/** Describes a decoded payload that is not a VERIDOCS reference. The text is shown, never opened. */
function payloadMessage(c: Exclude<QrClassification, { kind: "reference" }>): { title: string; body: string; shown?: string } {
  switch (c.kind) {
    case "foreign-url":
      return { title: "This QR code points somewhere else", body: `It links to ${c.host}, which is not a VERIDOCS verification link. VERIDOCS never opens links from QR codes; nothing was visited.`, shown: c.text };
    case "too-long":
      return { title: "QR content is too long", body: "VERIDOCS references are short. This code was ignored." };
    case "empty":
      return { title: "The QR code is empty", body: "Try again with a VERIDOCS credential QR code." };
    default:
      return { title: "Not a VERIDOCS credential QR code", body: "The code contains text that is not a credential reference. Nothing was opened.", shown: c.text };
  }
}

/**
 * Camera + image QR scanner. Frames are decoded in memory and discarded; no
 * image is stored, logged or sent anywhere. Only a valid opaque reference is
 * passed to `onReference`; any other content (including links) is displayed as
 * inert text and never navigated to.
 */
export function QrScanner({ onReference, disabled }: { onReference: (ref: string) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState<{ title: string; body: string; shown?: string } | null>(null);
  const imgId = useId();
  const [imgBusy, setImgBusy] = useState(false);

  function handle(text: string): boolean {
    const c = classifyQrPayload(text);
    if (c.kind === "reference") {
      setNotice(null);
      setOpen(false);
      onReference(c.reference);
      return true;
    }
    setNotice(payloadMessage(c));
    return false;
  }

  async function scanImage(file: File) {
    setImgBusy(true);
    setNotice(null);
    try {
      const text = await decodeImageFile(file);
      if (text === null) setNotice({ title: "No QR code found in that image", body: "Try a sharper, well-lit image where the whole code is visible." });
      else handle(text);
    } catch (e) {
      setNotice({ title: "The image could not be scanned", body: e instanceof Error ? e.message : "Unknown error" });
    } finally {
      setImgBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" disabled={disabled} onClick={() => { setNotice(null); setOpen(true); }}>
          <Icon.Camera className="size-5" /> Scan with camera
        </Button>
        <label htmlFor={imgId} className={`inline-flex h-11 cursor-pointer items-center gap-2 rounded-lg border border-border-strong bg-surface px-4 text-[0.95rem] font-medium hover:bg-surface-muted focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus ${disabled || imgBusy ? "pointer-events-none opacity-55" : ""}`}>
          <Icon.Qr className="size-5" /> {imgBusy ? "Scanning image…" : "Scan an image"}
          <input
            id={imgId}
            type="file"
            accept="image/*"
            className="sr-only"
            disabled={disabled || imgBusy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void scanImage(f);
            }}
          />
        </label>
      </div>
      {notice && !open ? <ScanNotice notice={notice} /> : null}
      <Dialog open={open} onClose={() => setOpen(false)} title="Scan a credential QR code" description="Point the camera at a VERIDOCS QR code. Frames are processed on this device and never saved or sent." variant="sheet">
        {open ? <CameraView onDecoded={handle} notice={notice} /> : null}
      </Dialog>
    </div>
  );
}

function ScanNotice({ notice }: { notice: { title: string; body: string; shown?: string } }) {
  return (
    <div role="status" className="rounded-lg border border-state-unknown/40 bg-surface p-3 text-sm">
      <p className="flex items-center gap-2 font-medium">
        <Icon.Alert className="size-4 shrink-0 text-state-unknown" /> {notice.title}
      </p>
      <p className="mt-1 text-fg-muted">{notice.body}</p>
      {notice.shown ? (
        <p className="mt-2 break-all rounded-md bg-surface px-2 py-1 font-mono text-xs" aria-label="Decoded content (not opened)">
          {notice.shown.slice(0, 300)}
        </p>
      ) : null}
    </div>
  );
}

function CameraView({ onDecoded, notice }: { onDecoded: (text: string) => boolean; notice: { title: string; body: string; shown?: string } | null }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const onDecodedRef = useRef(onDecoded);
  useEffect(() => {
    onDecodedRef.current = onDecoded;
  });
  const [failure, setFailure] = useState<CameraFailure | null>(null);
  const [starting, setStarting] = useState(true);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState<string>("");
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [decoder, setDecoder] = useState<string>("");
  const selectId = useId();

  useEffect(() => {
    let cancelled = false;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let lastText = "";

    const stop = () => {
      if (timer) clearTimeout(timer);
      timer = null;
      stopStream(stream);
      stream = null;
      const v = videoRef.current;
      if (v) v.srcObject = null;
    };

    const tick = async () => {
      const v = videoRef.current;
      const c = canvasRef.current;
      if (cancelled || !v || !c) return;
      try {
        const text = await decodeVideoFrame(v, c);
        if (cancelled) return;
        if (text && text !== lastText) {
          lastText = text;
          if (onDecodedRef.current(text)) return; // accepted: dialog closes, cleanup stops the stream
        }
      } catch {
        /* a single bad frame is ignored */
      }
      if (!cancelled) timer = setTimeout(() => void tick(), 200);
    };

    (async () => {
      const unavailable = cameraAvailability();
      if (unavailable) {
        setFailure(unavailable);
        setStarting(false);
        return;
      }
      setStarting(true);
      setFailure(null);
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } },
        });
        if (cancelled) return stop();
        const v = videoRef.current;
        if (!v) return stop();
        v.srcObject = stream;
        await v.play().catch(() => undefined);
        setDecoder(await decoderName());
        const all = await navigator.mediaDevices.enumerateDevices().catch(() => []);
        if (!cancelled) setDevices(all.filter((d) => d.kind === "videoinput"));
        setStarting(false);
        void tick();
      } catch (e) {
        if (!cancelled) {
          setFailure(classifyCameraError(e));
          setStarting(false);
        }
      }
    })();

    // Leaving the tab stops the camera; it is not restarted silently.
    const onHidden = () => {
      if (document.visibilityState === "hidden") {
        cancelled = true;
        stop();
        setFailure("unknown");
      }
    };
    document.addEventListener("visibilitychange", onHidden);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onHidden);
      stop();
    };
  }, [deviceId, facing]);

  return (
    <div className="space-y-3">
      {failure ? (
        <div role="alert" className="rounded-lg border border-state-unknown/40 bg-surface p-4 text-sm">
          <p className="font-medium">{FAILURE_TEXT[failure].title}</p>
          <p className="mt-1 text-fg-muted">{FAILURE_TEXT[failure].body}</p>
        </div>
      ) : (
        <div className="relative mx-auto aspect-square w-full max-w-sm overflow-hidden rounded-lg bg-surface-sunken">
          <video ref={videoRef} muted playsInline className="size-full object-cover" aria-label="Live camera preview" />
          <div aria-hidden className="pointer-events-none absolute inset-[15%] rounded-lg border-2 border-brand" />
          {starting ? <p className="absolute inset-x-0 bottom-3 text-center text-sm text-fg-muted">Starting camera…</p> : null}
        </div>
      )}
      <canvas ref={canvasRef} hidden />
      <p className="text-center text-sm text-fg-muted" aria-live="polite">
        {failure ? "" : starting ? "Waiting for camera permission" : "Looking for a QR code…"}
      </p>
      {notice ? <ScanNotice notice={notice} /> : null}
      {!failure || failure === "not-found" || failure === "in-use" ? (
        <div className="flex flex-wrap items-end gap-2">
          <Button
            variant="secondary"
            onClick={() => {
              setDeviceId("");
              setFacing((f) => (f === "environment" ? "user" : "environment"));
            }}
          >
            <Icon.Camera className="size-5" /> {facing === "environment" ? "Use front camera" : "Use rear camera"}
          </Button>
          {devices.length > 1 ? (
            <div className="min-w-0 flex-1">
              <label htmlFor={selectId} className="text-sm font-medium">
                Camera
              </label>
              <select id={selectId} value={deviceId} onChange={(e) => setDeviceId(e.target.value)} className="mt-1 h-11 w-full min-w-0 rounded-md border border-border-strong bg-surface-raised px-3 text-base sm:text-sm">
                <option value="">Automatic ({facing === "environment" ? "rear" : "front"})</option>
                {devices.map((d, i) => (
                  <option key={d.deviceId || i} value={d.deviceId}>
                    {d.label || `Camera ${i + 1}`}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
        </div>
      ) : null}
      {decoder ? <p className="text-xs text-fg-subtle">Decoder: {decoder === "BarcodeDetector" ? "browser BarcodeDetector" : "jsQR (open source, on device)"}. Frames are never stored or transmitted.</p> : null}
    </div>
  );
}
