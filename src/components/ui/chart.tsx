"use client";

import { useId, useState } from "react";

export interface Datum {
  label: string;
  value: number;
  /** CSS colour (token var). */
  color?: string;
}

/** Accessible chart frame: SVG is described, and a data table is one click away. */
function ChartFrame({ title, caption, data, unit, children }: { title: string; caption?: string; data: Datum[]; unit: string; children: React.ReactNode }) {
  const [table, setTable] = useState(false);
  const id = useId();
  return (
    <figure aria-labelledby={id} className="min-w-0">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <figcaption id={id} className="font-medium">
          {title}
        </figcaption>
        <button type="button" onClick={() => setTable((t) => !t)} aria-pressed={table} className="min-h-9 rounded-md px-2 text-xs font-medium text-brand-text hover:bg-surface-muted">
          {table ? "Show chart" : "Show data table"}
        </button>
      </div>
      {caption ? <p className="mt-0.5 text-xs text-fg-muted">{caption}</p> : null}
      <div className="mt-4">
        {table ? (
          <table className="w-full text-sm">
            <caption className="sr-only">{title}</caption>
            <thead>
              <tr className="border-b border-border text-left">
                <th scope="col" className="py-2 label-caps">Label</th>
                <th scope="col" className="py-2 text-right label-caps">{unit}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {data.map((d) => (
                <tr key={d.label}>
                  <th scope="row" className="py-1.5 text-left font-normal">{d.label}</th>
                  <td className="py-1.5 text-right tabular-nums">{d.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          children
        )}
      </div>
    </figure>
  );
}

/** Vertical bars with labelled axis. Bars grow in on mount (reduced-motion safe). */
export function BarChart({ title, caption, data, unit = "Count", height = 160 }: { title: string; caption?: string; data: Datum[]; unit?: string; height?: number }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const w = 100 / data.length;
  const summary = `${title}: ${data.map((d) => `${d.label} ${d.value}`).join(", ")}`;
  return (
    <ChartFrame title={title} caption={caption} data={data} unit={unit}>
      <svg viewBox={`0 0 100 ${height / 4 + 8}`} preserveAspectRatio="none" className="h-44 w-full" role="img" aria-label={summary}>
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <line key={f} x1="0" x2="100" y1={(height / 4) * (1 - f)} y2={(height / 4) * (1 - f)} stroke="var(--chart-grid)" strokeWidth="0.3" vectorEffect="non-scaling-stroke" />
        ))}
        {data.map((d, i) => {
          const h = (d.value / max) * (height / 4);
          return (
            <rect
              key={d.label}
              x={i * w + w * 0.18}
              width={w * 0.64}
              y={height / 4 - h}
              height={Math.max(h, 0.4)}
              rx="0.8"
              fill={d.color ?? "var(--chart-1)"}
              style={{ transformOrigin: `0 ${height / 4}px`, animation: `rise 420ms ${i * 25}ms var(--ease-out) both` }}
            />
          );
        })}
      </svg>
      <div className="mt-2 grid text-[0.68rem] text-fg-muted" style={{ gridTemplateColumns: `repeat(${data.length}, minmax(0,1fr))` }} aria-hidden="true">
        {data.map((d, i) => (
          <span key={d.label} className={`text-center ${data.length > 8 && i % 2 ? "invisible sm:visible" : ""}`}>
            {d.label}
          </span>
        ))}
      </div>
    </ChartFrame>
  );
}

/** Horizontal stacked proportion bar with a legend (better than a donut for small counts). */
export function ProportionBar({ title, caption, data, unit = "Count" }: { title: string; caption?: string; data: Datum[]; unit?: string }) {
  const total = data.reduce((s, d) => s + d.value, 0) || 1;
  return (
    <ChartFrame title={title} caption={caption} data={data} unit={unit}>
      <div className="flex h-3 w-full overflow-hidden rounded-full bg-surface-muted" role="img" aria-label={`${title}: ${data.map((d) => `${d.label} ${d.value}`).join(", ")}`}>
        {data.filter((d) => d.value > 0).map((d) => (
          <span key={d.label} className="h-full border-r-2 border-surface last:border-r-0" style={{ width: `${(d.value / total) * 100}%`, background: d.color }} />
        ))}
      </div>
      <ul className="mt-4 grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        {data.map((d) => (
          <li key={d.label} className="flex items-center gap-2">
            <span aria-hidden="true" className="size-2.5 shrink-0 rounded-sm" style={{ background: d.color }} />
            <span className="flex-1">{d.label}</span>
            <span className="tabular-nums text-fg-muted">{d.value}</span>
          </li>
        ))}
      </ul>
    </ChartFrame>
  );
}
