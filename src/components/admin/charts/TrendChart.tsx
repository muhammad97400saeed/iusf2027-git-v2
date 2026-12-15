"use client";

import { useEffect, useMemo, useRef, useState } from "react";

/** Validated pair (dataviz validator, light surface #fff): all checks pass. */
// University purple + orange; validated with the dataviz palette checker (CVD ΔE 21.5, contrast ≥ 3:1).
export const SERIES = { abstracts: "#654b99", projects: "#d93d0f" } as const;

export interface TrendPoint {
  day: string; // YYYY-MM-DD
  abstracts: number;
  projects: number;
}

interface Props {
  data: TrendPoint[];
  labels: { abstracts: string; projects: string; date: string; table: string };
  locale: string;
}

function niceMax(v: number) {
  if (v <= 4) return 4;
  const pow = 10 ** Math.floor(Math.log10(v));
  const n = v / pow;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return step * pow;
}

/**
 * Running totals of abstracts and projects per day. Two 2px lines, end dots
 * with a surface ring, direct end labels, a crosshair tooltip (pointer and
 * keyboard), and a table view.
 */
export function TrendChart({ data, labels, locale }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(280, entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const series = useMemo(() => {
    const out: { day: string; a: number; p: number; newA: number; newP: number }[] = [];
    for (const d of data) {
      const prev = out.at(-1);
      out.push({ day: d.day, a: (prev?.a ?? 0) + d.abstracts, p: (prev?.p ?? 0) + d.projects, newA: d.abstracts, newP: d.projects });
    }
    return out;
  }, [data]);

  const fmtDay = useMemo(
    () => new Intl.DateTimeFormat(locale === "ar" ? "ar-EG-u-nu-latn" : "en-GB", { day: "numeric", month: "short", timeZone: "UTC" }),
    [locale],
  );
  const dayLabel = (d: string) => fmtDay.format(new Date(`${d}T12:00:00Z`));

  const height = 240;
  const pad = { top: 16, right: 56, bottom: 28, left: 36 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const last = series.at(-1) ?? { a: 0, p: 0 };
  const max = niceMax(Math.max(last.a, last.p, 1));
  const ticks = [0, max / 4, max / 2, (3 * max) / 4, max];
  const x = (i: number) => pad.left + (series.length <= 1 ? 0 : (i / (series.length - 1)) * innerW);
  const y = (v: number) => pad.top + innerH - (v / max) * innerH;
  const path = (key: "a" | "p") => series.map((s, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(s[key]).toFixed(1)}`).join("");

  const endA = y(last.a);
  const endP = y(last.p);
  const tooClose = Math.abs(endA - endP) < 14;

  function locate(clientX: number) {
    const rect = wrap.current?.getBoundingClientRect();
    if (!rect || series.length === 0) return;
    const rel = (clientX - rect.left - pad.left) / innerW;
    setHover(Math.min(series.length - 1, Math.max(0, Math.round(rel * (series.length - 1)))));
  }

  const h = hover !== null ? series[hover] : null;
  const tipLeft = hover !== null ? Math.min(Math.max(x(hover) + 12, 0), width - 190) : 0;

  return (
    <div dir="ltr">
      <ul className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted" dir={locale === "ar" ? "rtl" : "ltr"}>
        <li className="flex items-center gap-2">
          <span className="h-0.5 w-4 rounded-full" style={{ background: SERIES.abstracts }} aria-hidden="true" />
          {labels.abstracts}
        </li>
        <li className="flex items-center gap-2">
          <span className="h-0.5 w-4 rounded-full" style={{ background: SERIES.projects }} aria-hidden="true" />
          {labels.projects}
        </li>
      </ul>
      <div
        ref={wrap}
        className="relative"
        onPointerMove={(e) => locate(e.clientX)}
        onPointerLeave={() => setHover(null)}
      >
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={`${labels.abstracts}: ${last.a}, ${labels.projects}: ${last.p}`}
          tabIndex={0}
          className="block touch-none outline-none focus-visible:ring-2 focus-visible:ring-accent-500"
          onKeyDown={(e) => {
            if (!series.length) return;
            if (e.key === "ArrowRight") setHover((i) => Math.min(series.length - 1, (i ?? series.length - 1) + 1));
            if (e.key === "ArrowLeft") setHover((i) => Math.max(0, (i ?? series.length - 1) - 1));
            if (e.key === "Escape") setHover(null);
          }}
          onBlur={() => setHover(null)}
        >
          {ticks.map((tk) => (
            <g key={tk}>
              <line x1={pad.left} x2={width - pad.right} y1={y(tk)} y2={y(tk)} stroke="#e6edf7" strokeWidth={1} />
              <text x={pad.left - 8} y={y(tk)} textAnchor="end" dominantBaseline="middle" className="fill-muted text-[11px] tabular-nums">
                {Math.round(tk).toLocaleString("en")}
              </text>
            </g>
          ))}
          {series.length > 0 &&
            [0, Math.floor((series.length - 1) / 2), series.length - 1].map((i, k) => (
              <text
                key={`${i}-${k}`}
                x={x(i)}
                y={height - 8}
                textAnchor={k === 0 ? "start" : k === 2 ? "end" : "middle"}
                className="fill-muted text-[11px]"
              >
                {dayLabel(series[i].day)}
              </text>
            ))}

          <path d={path("p")} fill="none" stroke={SERIES.projects} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          <path d={path("a")} fill="none" stroke={SERIES.abstracts} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />

          {series.length > 0 && (
            <>
              <circle cx={x(series.length - 1)} cy={endP} r={4} fill={SERIES.projects} stroke="#fff" strokeWidth={2} />
              <circle cx={x(series.length - 1)} cy={endA} r={4} fill={SERIES.abstracts} stroke="#fff" strokeWidth={2} />
              <text x={x(series.length - 1) + 10} y={tooClose ? Math.min(endA, endP) - 4 : endA} dominantBaseline="middle" className="fill-ink text-[12px] font-medium tabular-nums">
                {last.a}
              </text>
              <text x={x(series.length - 1) + 10} y={tooClose ? Math.max(endA, endP) + 10 : endP} dominantBaseline="middle" className="fill-ink text-[12px] font-medium tabular-nums">
                {last.p}
              </text>
            </>
          )}

          {h && hover !== null && (
            <g pointerEvents="none">
              <line x1={x(hover)} x2={x(hover)} y1={pad.top} y2={pad.top + innerH} stroke="#4f6079" strokeWidth={1} />
              <circle cx={x(hover)} cy={y(h.p)} r={4} fill={SERIES.projects} stroke="#fff" strokeWidth={2} />
              <circle cx={x(hover)} cy={y(h.a)} r={4} fill={SERIES.abstracts} stroke="#fff" strokeWidth={2} />
            </g>
          )}
        </svg>

        {h && (
          <div
            className="pointer-events-none absolute top-2 z-10 w-44 rounded-md border border-line bg-white p-3 text-xs shadow-md"
            style={{ left: tipLeft }}
            dir={locale === "ar" ? "rtl" : "ltr"}
            role="status"
          >
            <p className="mb-2 text-muted">{dayLabel(h.day)}</p>
            {(
              [
                ["a", "newA", SERIES.abstracts, labels.abstracts],
                ["p", "newP", SERIES.projects, labels.projects],
              ] as const
            ).map(([k, nk, color, label]) => (
              <div key={k} className="flex items-center justify-between gap-2 py-0.5">
                <span className="flex items-center gap-2 text-muted">
                  <span className="h-0.5 w-3 rounded-full" style={{ background: color }} aria-hidden="true" />
                  {label}
                </span>
                <span className="font-semibold tabular-nums text-ink">
                  {h[k]} <span className="font-normal text-muted">(+{h[nk]})</span>
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
      <details className="mt-3 text-sm" dir={locale === "ar" ? "rtl" : "ltr"}>
        <summary className="cursor-pointer text-brand-700">{labels.table}</summary>
        <div className="mt-2 max-h-64 overflow-auto rounded-md border border-line">
          <table className="w-full text-start text-xs tabular-nums">
            <thead className="sticky top-0 bg-brand-50">
              <tr>
                <th className="px-3 py-2 text-start font-medium">{labels.date}</th>
                <th className="px-3 py-2 text-start font-medium">{labels.abstracts}</th>
                <th className="px-3 py-2 text-start font-medium">{labels.projects}</th>
              </tr>
            </thead>
            <tbody>
              {[...series].reverse().map((s) => (
                <tr key={s.day} className="border-t border-line">
                  <td className="px-3 py-1.5">{dayLabel(s.day)}</td>
                  <td className="px-3 py-1.5">
                    {s.a} <span className="text-muted">(+{s.newA})</span>
                  </td>
                  <td className="px-3 py-1.5">
                    {s.p} <span className="text-muted">(+{s.newP})</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
