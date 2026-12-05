/**
 * Browser-only QR decoding. Frames are decoded in memory and immediately
 * discarded: nothing is stored, logged or transmitted.
 *
 * Primary decoder: the native BarcodeDetector (where the browser ships it with
 * "qr_code" support). Fallback: jsQR (Apache-2.0), lazy-loaded on first use.
 */

type Detector = { detect(src: CanvasImageSource | ImageData): Promise<{ rawValue: string }[]> };
type DetectorCtor = { new (o: { formats: string[] }): Detector; getSupportedFormats?: () => Promise<string[]> };

let nativeDetector: Promise<Detector | null> | null = null;

function getNative(): Promise<Detector | null> {
  if (!nativeDetector) {
    nativeDetector = (async () => {
      const Ctor = (globalThis as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
      if (!Ctor) return null;
      try {
        const formats = (await Ctor.getSupportedFormats?.()) ?? ["qr_code"];
        return formats.includes("qr_code") ? new Ctor({ formats: ["qr_code"] }) : null;
      } catch {
        return null;
      }
    })();
  }
  return nativeDetector;
}

export async function decoderName(): Promise<"BarcodeDetector" | "jsQR"> {
  return (await getNative()) ? "BarcodeDetector" : "jsQR";
}

/** Max edge in pixels we analyse; larger images are scaled down first (bounded memory/CPU). */
const MAX_EDGE = 1280;

function toImageData(src: CanvasImageSource, w: number, h: number, canvas?: HTMLCanvasElement): ImageData | null {
  const scale = Math.min(1, MAX_EDGE / Math.max(w, h));
  const cw = Math.max(1, Math.round(w * scale));
  const ch = Math.max(1, Math.round(h * scale));
  const c = canvas ?? document.createElement("canvas");
  c.width = cw;
  c.height = ch;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(src, 0, 0, cw, ch);
  return ctx.getImageData(0, 0, cw, ch);
}

async function decodeImageData(data: ImageData): Promise<string | null> {
  const jsQR = (await import("jsqr")).default;
  const r = jsQR(data.data, data.width, data.height, { inversionAttempts: "attemptBoth" });
  return r?.data ?? null;
}

/** Decodes one frame from a playing <video>. Returns null when no QR code is visible. */
export async function decodeVideoFrame(video: HTMLVideoElement, canvas: HTMLCanvasElement): Promise<string | null> {
  if (video.readyState < 2 || !video.videoWidth) return null;
  const native = await getNative();
  if (native) {
    try {
      const codes = await native.detect(video);
      return codes[0]?.rawValue ?? null;
    } catch {
      /* fall through to jsQR */
    }
  }
  const data = toImageData(video, video.videoWidth, video.videoHeight, canvas);
  return data ? decodeImageData(data) : null;
}

export const MAX_QR_IMAGE_BYTES = 10 * 1024 * 1024;

/** Decodes a QR code from an image file chosen by the user (never uploaded). */
export async function decodeImageFile(file: Blob): Promise<string | null> {
  if (file.size > MAX_QR_IMAGE_BYTES) throw new Error("Image is larger than 10 MB.");
  if (file.type && !file.type.startsWith("image/")) throw new Error("That file is not an image.");
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error("The image could not be read.");
  });
  try {
    const native = await getNative();
    if (native) {
      try {
        const codes = await native.detect(bitmap);
        if (codes[0]) return codes[0].rawValue;
      } catch {
        /* fall back */
      }
    }
    const data = toImageData(bitmap, bitmap.width, bitmap.height);
    return data ? decodeImageData(data) : null;
  } finally {
    bitmap.close();
  }
}

export type CameraFailure = "unsupported" | "insecure" | "denied" | "not-found" | "in-use" | "unknown";

export function classifyCameraError(e: unknown): CameraFailure {
  const n = (e as { name?: string } | null)?.name;
  if (n === "NotAllowedError" || n === "SecurityError") return "denied";
  if (n === "NotFoundError" || n === "OverconstrainedError") return "not-found";
  if (n === "NotReadableError" || n === "AbortError") return "in-use";
  return "unknown";
}

export function cameraAvailability(): CameraFailure | null {
  if (typeof window === "undefined") return "unsupported";
  if (!window.isSecureContext) return "insecure";
  if (!navigator.mediaDevices?.getUserMedia) return "unsupported";
  return null;
}

export function stopStream(stream: MediaStream | null) {
  stream?.getTracks().forEach((t) => t.stop());
}
