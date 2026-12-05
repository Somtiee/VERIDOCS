"use client";

import { useEffect, useId, useLayoutEffect, useRef } from "react";
import { Icon } from "./icons";

export type DialogVariant = "center" | "top" | "drawer-left" | "drawer-right" | "sheet" | "fullscreen";

const POSITION: Record<DialogVariant, string> = {
  center: "m-auto w-[min(32rem,calc(100vw-2rem))] max-h-[calc(100dvh-2rem)] rounded-xl open:animate-pop",
  top: "mx-auto mt-[10vh] w-[min(40rem,calc(100vw-1.5rem))] max-h-[80dvh] rounded-xl open:animate-pop",
  "drawer-left": "m-0 h-dvh max-h-dvh w-[min(20rem,86vw)] rounded-none rounded-r-xl open:animate-drawer-left",
  "drawer-right": "ml-auto mr-0 my-0 h-dvh max-h-dvh w-[min(28rem,92vw)] rounded-none rounded-l-xl open:animate-drawer-right",
  // Bottom sheet on phones, right drawer from md up.
  sheet:
    "mx-0 mb-0 mt-auto w-full max-w-none max-h-[88dvh] rounded-t-2xl pb-safe max-md:open:animate-sheet md:ml-auto md:mr-0 md:my-0 md:h-dvh md:max-h-dvh md:w-[min(30rem,92vw)] md:rounded-none md:rounded-l-xl md:open:animate-drawer-right",
  fullscreen: "m-0 h-dvh max-h-dvh w-screen max-w-none rounded-none open:animate-fade",
};

/**
 * Accessible modal built on native <dialog>.showModal(): background inert,
 * focus moves inside and is restored on close, Escape closes. Closes itself
 * when the route is hidden by Next's <Activity> (preserving-ui-state guide).
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  variant = "center",
  hideTitle = false,
  showClose = true,
  className = "",
  bodyClassName = "",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  /** Sticky footer (actions); stays reachable above the mobile keyboard. */
  footer?: React.ReactNode;
  variant?: DialogVariant;
  hideTitle?: boolean;
  /** Hide the corner close button (Escape and backdrop click still close). */
  showClose?: boolean;
  className?: string;
  bodyClassName?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  useLayoutEffect(() => () => onCloseRef.current(), []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      onClose={() => onCloseRef.current()}
      onCancel={(e) => {
        e.preventDefault();
        onCloseRef.current();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onCloseRef.current();
      }}
      className={`border border-border bg-surface-raised p-0 text-fg shadow-lg backdrop:bg-transparent ${POSITION[variant]} ${className}`}
    >
      <div className="flex h-full max-h-[inherit] flex-col">
        {variant === "sheet" ? (
          <div aria-hidden="true" className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-border-strong md:hidden" />
        ) : null}
        <div className={`flex shrink-0 items-start justify-between gap-4 px-5 pt-4 ${hideTitle ? "sr-only" : ""} ${showClose ? "pr-14" : ""}`}>
          <div className="min-w-0">
            <h2 id={titleId} className="font-display text-xl font-medium tracking-tight">
              {title}
            </h2>
            {description ? (
              <p id={descId} className="mt-1 text-sm text-fg-muted">
                {description}
              </p>
            ) : null}
          </div>
        </div>
        {showClose ? (
          <button
            type="button"
            onClick={() => onCloseRef.current()}
            className="absolute right-2.5 top-2.5 inline-flex size-11 items-center justify-center rounded-md text-fg-muted transition-colors hover:bg-surface-muted hover:text-fg"
            aria-label="Close"
          >
            <Icon.Close className="size-5" />
          </button>
        ) : null}
        <div className={`min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5 pt-4 ${bodyClassName}`}>{children}</div>
        {footer ? <div className="shrink-0 border-t border-border bg-surface-raised px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div> : null}
      </div>
    </dialog>
  );
}
