import { formatPKR } from "@/lib/pricing-tax";
import type { TrendPoint } from "@/lib/reports";

/** Compact axis figure: 1.2M, 45k, 800. */
function compact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1)}k`;
  return String(Math.round(n));
}

/** Round the axis maximum up to a clean figure (1, 2, 2.5, 5 × 10ⁿ). */
function niceMax(max: number): number {
  if (max <= 0) return 1000;
  const pow = 10 ** Math.floor(Math.log10(max));
  const step = [1, 2, 2.5, 5, 10].find((s) => s * pow >= max) ?? 10;
  return step * pow;
}

/**
 * Sales over time — one series, so no legend. Each column has a hover/focus
 * tooltip; the figures are also in the tables below the chart.
 */
export function TrendChart({ points, caption }: { points: TrendPoint[]; caption: string }) {
  const max = niceMax(Math.max(...points.map((p) => p.total), 0));
  const every = points.length > 16 ? Math.ceil(points.length / 12) : 1;
  const hasData = points.some((p) => p.total > 0);

  return (
    <figure>
      <figcaption className="mb-3 text-sm font-semibold">{caption}</figcaption>
      {!hasData ? (
        <p className="rounded-md border border-dashed border-gray-300 py-10 text-center text-sm text-gray-400">
          No sales in this period.
        </p>
      ) : (
        <div className="flex gap-2">
          <div className="flex h-44 w-9 shrink-0 flex-col justify-between text-right text-[10px] leading-none text-gray-500">
            <span>{compact(max)}</span>
            <span>{compact(max / 2)}</span>
            <span>0</span>
          </div>
          <div className="min-w-0 flex-1">
            <div className="relative h-44 border-b border-gray-300">
              <div className="pointer-events-none absolute inset-x-0 top-0 border-t border-gray-100" />
              <div className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-gray-100" />
              <div className="absolute inset-0 flex items-end gap-[2px]">
                {points.map((p, i) => (
                  <div
                    key={i}
                    tabIndex={0}
                    aria-label={`${p.title}: ${formatPKR(p.total)}, ${p.invoices} invoices`}
                    className="group relative flex h-full min-w-0 flex-1 items-end justify-center outline-none"
                  >
                    <div
                      className="w-full max-w-10 rounded-t-[4px] bg-brand-dark transition-colors group-hover:bg-brand group-focus:bg-brand"
                      style={{ height: `${(p.total / max) * 100}%`, minHeight: p.total > 0 ? 2 : 0 }}
                    />
                    <div
                      className={`pointer-events-none absolute bottom-full z-10 mb-1 hidden whitespace-nowrap rounded-md bg-gray-900 px-2 py-1 text-[11px] text-white shadow group-hover:block group-focus:block ${
                        i < points.length / 3 ? "left-0" : i > (points.length * 2) / 3 ? "right-0" : ""
                      }`}
                      style={{ bottom: `${Math.min((p.total / max) * 100, 80)}%` }}
                    >
                      <span className="block font-semibold">{p.title}</span>
                      {formatPKR(p.total)} · {p.invoices} invoice{p.invoices === 1 ? "" : "s"}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="mt-1 flex gap-[2px] text-[10px] text-gray-500">
              {points.map((p, i) => (
                <span key={i} className="min-w-0 flex-1 overflow-visible whitespace-nowrap text-center">
                  {i % every === 0 ? p.label : ""}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
    </figure>
  );
}

/** Inline magnitude bar for a table row (share of the largest row). */
export function ShareBar({ value, max }: { value: number; max: number }) {
  const pct = max > 0 ? Math.max(0, (value / max) * 100) : 0;
  return (
    <div className="h-2.5 w-full min-w-24 rounded-r-[4px] bg-gray-100" aria-hidden="true">
      <div className="h-full rounded-r-[4px] bg-brand-dark" style={{ width: `${pct}%`, minWidth: value > 0 ? 2 : 0 }} />
    </div>
  );
}
