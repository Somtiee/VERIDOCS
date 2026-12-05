"use client";

import { useId, useRef } from "react";

export interface TabDef {
  id: string;
  label: React.ReactNode;
  icon?: React.ReactNode;
}

/**
 * Accessible tabs (APG, automatic activation). The tab list scrolls
 * horizontally on narrow screens instead of wrapping or overflowing the page.
 */
export function Tabs({
  tabs,
  value,
  onChange,
  label,
  children,
  variant = "underline",
  className = "",
}: {
  tabs: TabDef[];
  value: string;
  onChange: (id: string) => void;
  label: string;
  /** Render function for the active panel. */
  children: (active: string) => React.ReactNode;
  variant?: "underline" | "pill";
  className?: string;
}) {
  const base = useId();
  const listRef = useRef<HTMLDivElement>(null);

  function move(delta: number) {
    const i = tabs.findIndex((t) => t.id === value);
    const next = tabs[(i + delta + tabs.length) % tabs.length];
    onChange(next.id);
    requestAnimationFrame(() => {
      const el = document.getElementById(`${base}-tab-${next.id}`);
      el?.focus();
      el?.scrollIntoView({ block: "nearest", inline: "nearest" });
    });
  }

  return (
    <div className={className}>
      <div
        ref={listRef}
        role="tablist"
        aria-label={label}
        className={`scrollbar-none flex relative overflow-x-auto ${variant === "underline" ? "gap-1 border-b border-border" : "gap-1 rounded-lg border border-border bg-surface-muted/60 p-1"}`}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") {
            e.preventDefault();
            move(1);
          }
          if (e.key === "ArrowLeft") {
            e.preventDefault();
            move(-1);
          }
          if (e.key === "Home") {
            e.preventDefault();
            move(-tabs.findIndex((t) => t.id === value));
          }
          if (e.key === "End") {
            e.preventDefault();
            move(tabs.length - 1 - tabs.findIndex((t) => t.id === value));
          }
        }}
      >
        {tabs.map((t) => {
          const active = t.id === value;
          return (
            <button
              key={t.id}
              id={`${base}-tab-${t.id}`}
              role="tab"
              type="button"
              aria-selected={active}
              aria-controls={`${base}-panel`}
              tabIndex={active ? 0 : -1}
              onClick={() => onChange(t.id)}
              className={
                variant === "underline"
                  ? `relative inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap px-3.5 text-sm font-medium transition-colors ${
                      active ? "text-fg" : "text-fg-muted hover:text-fg"
                    } after:absolute after:inset-x-2 after:-bottom-px after:h-0.5 after:rounded-full after:transition-transform after:duration-200 ${
                      active ? "after:scale-x-100 after:bg-brand" : "after:scale-x-0 after:bg-brand"
                    }`
                  : `inline-flex min-h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-md px-3 text-sm font-medium transition-colors ${
                      active ? "bg-surface-raised text-fg shadow-sm" : "text-fg-muted hover:text-fg"
                    }`
              }
            >
              {t.icon}
              {t.label}
            </button>
          );
        })}
      </div>
      <div
        id={`${base}-panel`}
        role="tabpanel"
        aria-labelledby={`${base}-tab-${value}`}
        tabIndex={0}
        key={value}
        className="animate-fade pt-5 focus-visible:outline-offset-4"
      >
        {children(value)}
      </div>
    </div>
  );
}

/** Segmented single-choice control rendered as a radio group. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  className = "",
}: {
  label: string;
  value: T;
  options: { value: T; label: React.ReactNode; icon?: React.ReactNode }[];
  onChange: (v: T) => void;
  className?: string;
}) {
  const name = useId();
  return (
    <fieldset className={`inline-flex rounded-lg border border-border bg-surface-muted/60 p-1 ${className}`}>
      <legend className="sr-only">{label}</legend>
      {options.map((o) => (
        <label
          key={o.value}
          className={`inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-md px-3 text-sm font-medium transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-focus ${
            value === o.value ? "bg-surface-raised text-fg shadow-sm" : "text-fg-muted hover:text-fg"
          }`}
        >
          <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="sr-only" />
          {o.icon}
          {o.label}
        </label>
      ))}
    </fieldset>
  );
}
