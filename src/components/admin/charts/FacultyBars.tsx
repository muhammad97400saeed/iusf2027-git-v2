"use client";

import { useState } from "react";
import { SERIES } from "./TrendChart";

export interface FacultyCount {
  id: string;
  label: string;
  abstracts: number;
  projects: number;
}

/**
 * Horizontal grouped bars per faculty (abstracts, projects). Bars grow from
 * the inline-start baseline (right in Arabic), 10px thick with a 2px gap,
 * rounded only at the data end, value at the tip, per-bar hover/focus tooltip.
 */
export function FacultyBars({
  rows,
  labels,
}: {
  rows: FacultyCount[];
  labels: { abstracts: string; projects: string };
}) {
  const [active, setActive] = useState<string | null>(null);
  const max = Math.max(1, ...rows.flatMap((r) => [r.abstracts, r.projects]));
  return (
    <div>
      <ul className="mb-4 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
        {(["abstracts", "projects"] as const).map((k) => (
          <li key={k} className="flex items-center gap-2">
            <span className="size-2.5 rounded-sm" style={{ background: SERIES[k] }} aria-hidden="true" />
            {labels[k]}
          </li>
        ))}
      </ul>
      <ul className="space-y-3">
        {rows.map((r) => (
          <li key={r.id} className="grid grid-cols-[minmax(6rem,10.5rem)_1fr] items-center gap-3">
            <span className="truncate text-sm text-ink" title={r.label}>
              {r.label}
            </span>
            <div className="space-y-0.5 border-s border-line ps-0">
              {(["abstracts", "projects"] as const).map((k) => {
                const key = `${r.id}-${k}`;
                const value = r[k];
                return (
                  <div
                    key={k}
                    className="relative flex h-3 items-center gap-2"
                    tabIndex={0}
                    aria-label={`${r.label} — ${labels[k]}: ${value}`}
                    onPointerEnter={() => setActive(key)}
                    onPointerLeave={() => setActive(null)}
                    onFocus={() => setActive(key)}
                    onBlur={() => setActive(null)}
                  >
                    <span
                      className="block h-2.5 rounded-e-[4px] transition-opacity"
                      style={{
                        width: value ? `max(3px, calc((100% - 2.5rem) * ${value / max}))` : 0,
                        background: SERIES[k],
                        opacity: active && active !== key ? 0.55 : 1,
                      }}
                      aria-hidden="true"
                    />
                    <span className="text-xs font-medium tabular-nums text-ink">{value}</span>
                    {active === key && (
                      <span className="pointer-events-none absolute -top-9 start-0 z-10 whitespace-nowrap rounded-md border border-line bg-white px-2 py-1 text-xs shadow-md" role="status">
                        <strong className="tabular-nums">{value}</strong> <span className="text-muted">{labels[k]}</span>
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
