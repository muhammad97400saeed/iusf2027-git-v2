import Link from "next/link";
import { FacultyIcon } from "@/components/ui/FacultyIcon";
import type { Locale } from "@/lib/i18n/config";

export interface ConstellationNode {
  slug: string;
  label: string;
  name: string;
  icon: string;
}

/**
 * The eight faculties arranged around the forum, linked to the centre and to
 * each other — a picture of "connecting ideas" across disciplines. The links
 * draw once on page load (the page's only ambient motion); nodes are real
 * links to each faculty page.
 */
export function FacultyConstellation({
  locale,
  nodes,
  centerLabel,
  label,
}: {
  locale: Locale;
  nodes: ConstellationNode[];
  centerLabel: string;
  label: string;
}) {
  const n = Math.max(nodes.length, 1);
  const mirror = locale === "ar" ? -1 : 1;
  const points = nodes.map((node, i) => {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    return {
      ...node,
      x: 50 + mirror * 37 * Math.cos(angle),
      y: 50 + 37 * Math.sin(angle),
    };
  });

  // Spokes to the centre, the outer ring, and a few cross-faculty chords.
  const lines: { x1: number; y1: number; x2: number; y2: number; kind: "spoke" | "ring" | "chord" }[] = [];
  points.forEach((p, i) => {
    lines.push({ x1: 50, y1: 50, x2: p.x, y2: p.y, kind: "spoke" });
    const next = points[(i + 1) % points.length];
    if (points.length > 2) lines.push({ x1: p.x, y1: p.y, x2: next.x, y2: next.y, kind: "ring" });
    if (points.length >= 8 && i % 2 === 0) {
      const chord = points[(i + 3) % points.length];
      lines.push({ x1: p.x, y1: p.y, x2: chord.x, y2: chord.y, kind: "chord" });
    }
  });

  return (
    <figure aria-label={label} className="relative mx-auto aspect-square w-full max-w-[34rem]">
      <svg viewBox="0 0 100 100" className="absolute inset-0 size-full" aria-hidden="true">
        <circle cx="50" cy="50" r="37" fill="none" stroke="var(--color-brand-100)" strokeWidth="0.3" />
        {lines.map((l, i) => (
          <line
            key={i}
            x1={l.x1}
            y1={l.y1}
            x2={l.x2}
            y2={l.y2}
            pathLength={1}
            strokeDasharray="1"
            strokeDashoffset="1"
            className="animate-draw"
            style={{ animationDelay: `${(l.kind === "spoke" ? 0 : l.kind === "ring" ? 0.5 : 0.9) + (i % 8) * 0.06}s` }}
            stroke={l.kind === "chord" ? "var(--color-accent-500)" : "var(--color-brand-600)"}
            strokeOpacity={l.kind === "spoke" ? 0.55 : l.kind === "ring" ? 0.35 : 0.6}
            strokeWidth={l.kind === "chord" ? 0.35 : 0.3}
            strokeLinecap="round"
          />
        ))}
      </svg>

      <div className="absolute left-1/2 top-1/2 flex size-[24%] -translate-x-1/2 -translate-y-1/2 animate-node items-center justify-center rounded-full bg-brand-900 text-center shadow-[0_0_0_10px_var(--color-brand-50)]">
        <span className="px-2 text-[clamp(0.85rem,1.6vw,1.25rem)] font-semibold leading-tight text-white ltr-isolate">{centerLabel}</span>
      </div>

      <ul>
        {points.map((p, i) => (
          <li
            key={p.slug}
            className="absolute -translate-x-1/2 -translate-y-1/2"
            style={{ left: `${p.x}%`, top: `${p.y}%` }}
          >
            <Link
              href={`/${locale}/faculties/${p.slug}`}
              title={p.name}
              className="group flex w-28 animate-node flex-col items-center gap-1.5 text-center"
              style={{ animationDelay: `${0.15 + i * 0.07}s` }}
            >
              <span className="flex size-14 items-center justify-center rounded-full border border-brand-200 bg-white text-brand-700 transition-colors group-hover:border-brand-700 group-hover:bg-brand-700 group-hover:text-white group-focus-visible:bg-brand-700 group-focus-visible:text-white">
                <FacultyIcon name={p.icon} className="size-6" strokeWidth={1.6} />
              </span>
              <span className="rounded bg-white/90 px-1 text-[0.8rem] font-medium leading-snug text-ink group-hover:text-brand-700">
                {p.label}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </figure>
  );
}
