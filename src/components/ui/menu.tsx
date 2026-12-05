"use client";

import Link from "next/link";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";

export interface MenuItem {
  label: string;
  description?: string;
  href?: string;
  onSelect?: () => void;
  icon?: React.ReactNode;
  checked?: boolean;
  disabled?: boolean;
}

/**
 * Menu button (WAI-ARIA APG): Enter/Space/ArrowDown opens and focuses the first
 * item; arrows, Home/End move; Escape or Tab closes and returns focus.
 *
 * The list renders in the browser's top layer (native Popover API,
 * popover="manual") with fixed coordinates computed from the trigger, so it
 * is never clipped by an `overflow: hidden/auto` ancestor (e.g. a scrolling
 * table) and needs no z-index. It flips upward when there is no room below,
 * is clamped inside the viewport, and follows scroll/resize. Browsers without
 * the Popover API fall back to plain fixed positioning.
 */
export function Menu({
  label,
  trigger,
  items,
  align = "start",
  triggerClassName = "",
  menuClassName = "",
  selectable = false,
  nameFromContent = false,
}: {
  label: string;
  trigger: React.ReactNode;
  items: MenuItem[];
  align?: "start" | "end";
  triggerClassName?: string;
  menuClassName?: string;
  /** Renders items as menuitemradio with aria-checked. */
  selectable?: boolean;
  /** Trigger has visible text: take its accessible name from content (WCAG 2.5.3). */
  nameFromContent?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const openMenu = () => setOpen(true);
  const id = useId();
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => () => setOpen(false), []);

  // Show in the top layer and position against the trigger (no React state: direct style writes).
  useLayoutEffect(() => {
    const el = list.current;
    if (!open || !el) return;
    try {
      el.showPopover?.();
    } catch {
      /* already shown or unsupported */
    }
    const place = () => {
      const r = btn.current?.getBoundingClientRect();
      if (!r) return;
      const vw = document.documentElement.clientWidth;
      const vh = window.innerHeight;
      const below = vh - r.bottom;
      // Open upward when there is no room below (e.g. above the mobile bottom navigation).
      const up = below < 360 && r.top > below;
      const room = Math.max(160, (up ? r.top : below) - 16);
      el.style.maxHeight = `${Math.min(384, room)}px`;
      el.style.top = up ? "auto" : `${r.bottom + 8}px`;
      el.style.bottom = up ? `${vh - r.top + 8}px` : "auto";
      const w = el.offsetWidth;
      const left = align === "end" ? r.right - w : r.left;
      el.style.left = `${Math.max(8, Math.min(left, vw - w - 8))}px`;
      el.dataset.side = up ? "top" : "bottom";
    };
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
      try {
        el.hidePopover?.();
      } catch {
        /* not shown */
      }
    };
  }, [open, align]);

  const focusItem = (i: number) => {
    const els = list.current?.querySelectorAll<HTMLElement>("[role^=menuitem]:not([aria-disabled=true])");
    if (!els || els.length === 0) return;
    els[(i + els.length) % els.length].focus();
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!list.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false);
    };
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
        btn.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onEscape);
    requestAnimationFrame(() => focusItem(0));
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onEscape);
    };
  }, [open]);

  function close(returnFocus = true) {
    setOpen(false);
    if (returnFocus) btn.current?.focus();
  }

  function onKey(e: React.KeyboardEvent) {
    const els = Array.from(list.current?.querySelectorAll<HTMLElement>("[role^=menuitem]:not([aria-disabled=true])") ?? []);
    const idx = els.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      focusItem(idx + 1);
    }
    else if (e.key === "ArrowUp") {
      e.preventDefault();
      focusItem(idx - 1);
    }
    else if (e.key === "Home") {
      e.preventDefault();
      focusItem(0);
    }
    else if (e.key === "End") {
      e.preventDefault();
      focusItem(els.length - 1);
    }
    else if (e.key === "Escape") {
      e.preventDefault();
      close();
    }
    else if (e.key === "Tab") close(false);
  }

  const role = selectable ? "menuitemradio" : "menuitem";
  const itemCls =
    "flex w-full min-h-11 items-start gap-3 rounded-md px-3 py-2 text-left text-sm text-fg outline-none transition-colors hover:bg-surface-muted focus-visible:bg-surface-muted focus-visible:outline-none aria-disabled:cursor-not-allowed aria-disabled:opacity-50";

  return (
    <div className="relative">
      <button
        ref={btn}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={nameFromContent ? undefined : label}
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            openMenu();
          }
        }}
        className={triggerClassName}
      >
        {trigger}
      </button>
      {open ? (
        <div
          ref={list}
          id={id}
          role="menu"
          aria-label={label}
          popover="manual"
          onKeyDown={onKey}
          className={`fixed inset-auto m-0 max-h-[min(24rem,70vh)] min-w-56 max-w-[calc(100vw-1rem)] overflow-y-auto animate-pop rounded-lg border border-border bg-surface-raised p-1.5 text-fg shadow-lg ${menuClassName}`}
        >
          {items.map((it) => {
            const content = (
              <>
                {it.icon ? <span className="mt-0.5 shrink-0 text-brand-text">{it.icon}</span> : null}
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{it.label}</span>
                  {it.description ? <span className="mt-0.5 block text-xs text-fg-muted">{it.description}</span> : null}
                </span>
                {selectable ? (
                  <span aria-hidden="true" className={`mt-0.5 text-brand-text ${it.checked ? "" : "invisible"}`}>
                    ✓
                  </span>
                ) : null}
              </>
            );
            return it.href ? (
              <Link key={it.label} href={it.href} role={role} tabIndex={-1} onClick={() => {
                  it.onSelect?.();
                  setTimeout(() => close(false), 0);
                }} className={itemCls}>
                {content}
              </Link>
            ) : (
              <button
                key={it.label}
                type="button"
                role={role}
                tabIndex={-1}
                aria-checked={selectable ? !!it.checked : undefined}
                aria-disabled={it.disabled || undefined}
                onClick={() => {
                  if (it.disabled) return;
                  it.onSelect?.();
                  close();
                }}
                className={itemCls}
              >
                {content}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
