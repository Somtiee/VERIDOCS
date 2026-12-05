"use client";

import { createContext, useCallback, useContext, useState } from "react";
import { Icon } from "./icons";

type Tone = "success" | "info" | "error";
interface Toast {
  id: number;
  message: string;
  tone: Tone;
}

const ToastContext = createContext<(message: string, tone?: Tone) => void>(() => {});

export function useToast() {
  return useContext(ToastContext);
}

/**
 * Live region for toasts. Success and info toasts dismiss after 6 s; error
 * toasts stay until dismissed (WCAG 2.2.1: an error must not vanish before it
 * can be read) and are announced assertively. All can be dismissed manually.
 */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const push = useCallback(
    (message: string, tone: Tone = "success") => {
      const id = Date.now() + Math.random();
      setToasts((t) => [...t.slice(-2), { id, message, tone }]);
      if (tone !== "error") window.setTimeout(() => dismiss(id), 6000);
    },
    [dismiss],
  );

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-4 z-[90] flex flex-col items-center gap-2 px-4 sm:items-end sm:pr-6"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            role={t.tone === "error" ? "alert" : "status"}
            className="pointer-events-auto flex w-full max-w-sm animate-rise items-center gap-3 rounded-xl border border-border bg-surface px-4 py-3 text-sm shadow-card"
          >
            {t.tone === "error" ? (
              <Icon.Alert className="size-5 shrink-0 text-state-invalid" />
            ) : t.tone === "info" ? (
              <Icon.Info className="size-5 shrink-0 text-brand-text" />
            ) : (
              <Icon.Check className="size-5 shrink-0 text-state-verified" />
            )}
            <span className="flex-1">{t.message}</span>
            <button
              type="button"
              onClick={() => dismiss(t.id)}
              className="inline-flex size-8 items-center justify-center rounded-md text-fg-muted hover:bg-surface-muted"
              aria-label="Dismiss notification"
            >
              <Icon.Close className="size-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
