import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { formatPKR } from "@/lib/pricing-tax";
import { getSettings } from "@/lib/settings";
import { PAYMENT_LABELS } from "@/lib/types";
import {
  businessDateValue,
  formatDay,
  formatPkDateTime,
  pkDateString,
  praDueDate,
  rangeQuery,
  resolveRange,
  type Period,
} from "@/lib/dates";
import { getDrawerTotals, getFiscalSyncSummary, getSalesReport, type FiscalSyncSummary } from "@/lib/reports";
import { ShareBar, TrendChart } from "@/components/reports/Charts";
import ZReportForm from "@/components/reports/ZReportForm";

export const dynamic = "force-dynamic";

const TABS: { period: Period; label: string }[] = [
  { period: "daily", label: "Daily" },
  { period: "weekly", label: "Weekly" },
  { period: "monthly", label: "Monthly" },
  { period: "yearly", label: "Yearly" },
  { period: "custom", label: "Custom Range" },
];

const TREND_CAPTION = { hour: "Sales by hour", day: "Sales by day", month: "Sales by month" } as const;

const cardCls = "rounded-lg border border-gray-200 bg-white p-4";
const thCls = "px-3 py-2 font-medium";
const tdCls = "px-3 py-2";
const btnCls = "rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-gray-50";
const dateCls = "rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm outline-none focus:border-brand";

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; date?: string; from?: string; to?: string }>;
}) {
  const range = resolveRange(await searchParams);
  const today = pkDateString();
  const isDaily = range.period === "daily";

  const [report, sync, settings, drawer, closing] = await Promise.all([
    getSalesReport(range),
    getFiscalSyncSummary(range),
    getSettings(),
    isDaily ? getDrawerTotals(range.from) : null,
    isDaily ? prisma.cashClosing.findUnique({ where: { businessDate: businessDateValue(range.from) } }) : null,
  ]);
  const { kpis, pra } = report;
  const query = rangeQuery(range);
  const maxPayment = Math.max(...report.payments.map((p) => p.total), 0);
  const maxCategory = Math.max(...report.categories.map((c) => c.total), 0);
  const staffTotals = report.staff.reduce(
    (a, s) => ({ services: a.services + s.servicesPerformed, net: a.net + s.netRevenue, commission: a.commission + s.commission }),
    { services: 0, net: 0, commission: 0 },
  );
  const praShare = pra.total > 0 ? (pra.cashPayable / pra.total) * 100 : 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Sales &amp; Tax Reports</h1>
        <div className="flex flex-wrap gap-2">
          <a
            href={`/reports/export?${query}`}
            className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark"
          >
            Export CSV Report
          </a>
          <a
            href={`/reports/export/pdf?${query}`}
            className="rounded-lg border border-brand bg-white px-4 py-2 text-sm font-semibold text-brand-dark hover:bg-brand-light"
          >
            Export PDF Report
          </a>
        </div>
      </div>

      {/* ---------------- Period selection ---------------- */}
      <div className="space-y-3 rounded-lg border border-gray-200 bg-white p-3">
        <nav className="flex gap-1 overflow-x-auto" aria-label="Report period">
          {TABS.map((t) => (
            <Link
              key={t.period}
              href={`/reports?period=${t.period}`}
              aria-current={range.period === t.period ? "page" : undefined}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium ${
                range.period === t.period ? "bg-brand text-white" : "text-gray-700 hover:bg-brand-light hover:text-brand-dark"
              }`}
            >
              {t.label}
            </Link>
          ))}
        </nav>

        <div className="flex flex-wrap items-center gap-2">
          {range.period === "custom" ? (
            <form method="get" className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="period" value="custom" />
              <label className="text-xs text-gray-600">
                <span className="mb-1 block">From</span>
                <input type="date" name="from" defaultValue={range.from} max={today} required className={dateCls} />
              </label>
              <label className="text-xs text-gray-600">
                <span className="mb-1 block">To</span>
                <input type="date" name="to" defaultValue={range.to} max={today} required className={dateCls} />
              </label>
              <button type="submit" className={btnCls}>
                Apply
              </button>
            </form>
          ) : (
            <>
              <Link href={`/reports?period=${range.period}&date=${range.prev}`} className={btnCls}>
                ← Previous
              </Link>
              {range.next && range.next <= today ? (
                <Link href={`/reports?period=${range.period}&date=${range.next}`} className={btnCls}>
                  Next →
                </Link>
              ) : (
                <span className={`${btnCls} cursor-not-allowed opacity-40`}>Next →</span>
              )}
              <form method="get" className="flex items-center gap-2">
                <input type="hidden" name="period" value={range.period} />
                <input
                  key={range.from}
                  type="date"
                  name="date"
                  defaultValue={range.from}
                  max={today}
                  required
                  aria-label="Jump to date"
                  className={dateCls}
                />
                <button type="submit" className={btnCls}>
                  Go
                </button>
              </form>
            </>
          )}
          <p className="ml-auto text-sm font-semibold text-gray-800">{range.label}</p>
        </div>
      </div>

      {/* ---------------- KPI cards ---------------- */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Gross Sales" value={formatPKR(kpis.grossSales)} hint="List value before discounts" />
        <Kpi label="Net Revenue (ex-tax)" value={formatPKR(kpis.netRevenue)} hint="After discounts, before tax" />
        <Kpi label="Total Discounts" value={formatPKR(kpis.totalDiscounts)} hint="Item + bill discounts" />
        <Kpi label="Total Collected" value={formatPKR(kpis.totalCollected)} hint="Net revenue + taxes" />
        <Kpi label={`PRA Service Tax (${settings.serviceTaxRate}%)`} value={formatPKR(kpis.praTax)} hint="Punjab sales tax on services" />
        <Kpi
          label={`FBR Retail Goods GST (${settings.goodsTaxRate}%)`}
          value={formatPKR(kpis.fbrTax)}
          hint="Federal GST on retail products"
        />
        <Kpi label="Total Invoices" value={kpis.invoices.toLocaleString("en-PK")} hint="Completed invoices" />
        <Kpi label="Average Ticket Size" value={formatPKR(kpis.averageTicket)} hint="Total collected ÷ invoices" />
      </div>

      {report.voided.count > 0 && (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {report.voided.count} voided invoice{report.voided.count === 1 ? "" : "s"} worth {formatPKR(report.voided.total)} in
          this period {report.voided.count === 1 ? "is" : "are"} excluded from every figure on this page.
        </p>
      )}

      {/* ---------------- PRA / FBR sync status ---------------- */}
      <section className={cardCls} aria-labelledby="sync-heading">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="sync-heading" className="font-semibold">
            Tax Authority Sync
          </h2>
          <Link href="/invoices" className="text-xs font-medium text-brand-dark hover:underline">
            Open invoices to retry →
          </Link>
        </div>
        <div className="mt-2 space-y-2">
          <SyncRow label="PRA (services)" counts={sync.pra} />
          <SyncRow label="FBR (retail goods)" counts={sync.fbr} />
        </div>
        {sync.creditNotesWaiting > 0 && (
          <p className="mt-2 text-xs text-red-700">
            {sync.creditNotesWaiting} voided invoice{sync.creditNotesWaiting === 1 ? "" : "s"} still{" "}
            {sync.creditNotesWaiting === 1 ? "has" : "have"} a PRA credit note waiting to be sent.
          </p>
        )}
        <p className="mt-2 text-xs text-gray-500">
          Completed invoices in this period. Pending and failed invoices are included in the sales and tax figures on this page
          but have not reached the tax authority yet.
        </p>
      </section>

      {/* ---------------- PRA filing reconciliation ---------------- */}
      <section className="rounded-lg border-2 border-brand bg-white p-4" aria-labelledby="pra-heading">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="pra-heading" className="font-semibold">
            PRA Monthly Filing Reconciliation
          </h2>
          <p className="text-xs text-gray-500">
            {range.period === "monthly"
              ? `Filing month: ${range.label}`
              : `Showing ${range.label} — switch to Monthly for the filing figure`}
          </p>
        </div>
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          <div className="rounded-md bg-brand-light p-3">
            <p className="text-xs font-medium text-gray-600">1. Cash PRA Tax Payable</p>
            <p className="mt-1 text-2xl font-bold text-gray-900">{formatPKR(pra.cashPayable)}</p>
            <p className="mt-1 text-xs text-gray-600">
              From {pra.cashInvoices} cash invoice{pra.cashInvoices === 1 ? "" : "s"}. Due for deposit by{" "}
              <strong>{formatDay(praDueDate(range.to))}</strong>.
            </p>
          </div>
          <div className="rounded-md bg-gray-50 p-3">
            <p className="text-xs font-medium text-gray-600">2. Bank-Withheld PRA Tax</p>
            <p className="mt-1 text-2xl font-bold text-gray-900">{formatPKR(pra.bankWithheld)}</p>
            <p className="mt-1 text-xs text-gray-600">
              From {pra.nonCashInvoices} card, JazzCash / EasyPaisa and bank transfer invoice
              {pra.nonCashInvoices === 1 ? "" : "s"} — collected by the payment operators.
            </p>
          </div>
          <div className="rounded-md bg-gray-50 p-3">
            <p className="text-xs font-medium text-gray-600">Total PRA Service Tax ({settings.serviceTaxRate}%)</p>
            <p className="mt-1 text-2xl font-bold text-gray-900">{formatPKR(pra.total)}</p>
            <div
              className="mt-2 flex h-2.5 gap-[2px] overflow-hidden rounded-[4px]"
              role="img"
              aria-label={`Cash payable ${praShare.toFixed(0)}%, bank-withheld ${(pra.total > 0 ? 100 - praShare : 0).toFixed(0)}%`}
            >
              {pra.total > 0 ? (
                <>
                  <div className="bg-brand-dark" style={{ width: `${praShare}%` }} />
                  <div className="flex-1 bg-gray-400" />
                </>
              ) : (
                <div className="flex-1 bg-gray-200" />
              )}
            </div>
            <p className="mt-1 flex justify-between text-xs text-gray-600">
              <span>
                <span className="mr-1 inline-block h-2 w-2 rounded-sm bg-brand-dark" />
                Cash {praShare.toFixed(0)}%
              </span>
              <span>
                <span className="mr-1 inline-block h-2 w-2 rounded-sm bg-gray-400" />
                Bank-withheld {(pra.total > 0 ? 100 - praShare : 0).toFixed(0)}%
              </span>
            </p>
          </div>
        </div>
      </section>

      {/* ---------------- Trend ---------------- */}
      <section className={cardCls}>
        <TrendChart points={report.trend.points} caption={`${TREND_CAPTION[report.trend.unit]} — total collected (Rs.)`} />
      </section>

      {/* ---------------- Payment method & category ---------------- */}
      <div className="grid gap-4 xl:grid-cols-2">
        <section className={`${cardCls} overflow-x-auto`}>
          <h2 className="mb-3 text-sm font-semibold">Revenue &amp; Tax by Payment Method</h2>
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs uppercase text-gray-500">
              <tr>
                <th className={thCls}>Method</th>
                <th className={`${thCls} text-right`}>Invoices</th>
                <th className={`${thCls} text-right`}>Net revenue</th>
                <th className={`${thCls} text-right`}>PRA tax</th>
                <th className={`${thCls} text-right`}>FBR GST</th>
                <th className={`${thCls} text-right`}>Total</th>
                <th className={thCls}>
                  <span className="sr-only">Share</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {report.payments.map((p) => (
                <tr key={p.method} className="border-t border-gray-100">
                  <td className={`${tdCls} whitespace-nowrap font-medium`}>{PAYMENT_LABELS[p.method]}</td>
                  <td className={`${tdCls} text-right`}>{p.invoices}</td>
                  <td className={`${tdCls} text-right`}>{formatPKR(p.netRevenue)}</td>
                  <td className={`${tdCls} text-right`}>{formatPKR(p.praTax)}</td>
                  <td className={`${tdCls} text-right`}>{formatPKR(p.fbrTax)}</td>
                  <td className={`${tdCls} text-right font-semibold`}>{formatPKR(p.total)}</td>
                  <td className={`${tdCls} w-1/5`}>
                    <ShareBar value={p.total} max={maxPayment} />
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-gray-200 font-semibold">
                <td className={tdCls}>Total</td>
                <td className={`${tdCls} text-right`}>{kpis.invoices}</td>
                <td className={`${tdCls} text-right`}>{formatPKR(kpis.netRevenue)}</td>
                <td className={`${tdCls} text-right`}>{formatPKR(kpis.praTax)}</td>
                <td className={`${tdCls} text-right`}>{formatPKR(kpis.fbrTax)}</td>
                <td className={`${tdCls} text-right`}>{formatPKR(kpis.totalCollected)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </section>

        <section className={`${cardCls} overflow-x-auto`}>
          <h2 className="mb-3 text-sm font-semibold">Revenue by Service Category</h2>
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs uppercase text-gray-500">
              <tr>
                <th className={thCls}>Category</th>
                <th className={`${thCls} text-right`}>Qty</th>
                <th className={`${thCls} text-right`}>Net revenue</th>
                <th className={`${thCls} text-right`}>Tax</th>
                <th className={`${thCls} text-right`}>Total</th>
                <th className={thCls}>
                  <span className="sr-only">Share</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {report.categories.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-8 text-center text-gray-400">
                    No sales in this period.
                  </td>
                </tr>
              )}
              {report.categories.map((c) => (
                <tr key={c.category} className="border-t border-gray-100">
                  <td className={`${tdCls} whitespace-nowrap font-medium`}>{c.category}</td>
                  <td className={`${tdCls} text-right`}>{c.quantity}</td>
                  <td className={`${tdCls} text-right`}>{formatPKR(c.netRevenue)}</td>
                  <td className={`${tdCls} text-right`}>{formatPKR(c.tax)}</td>
                  <td className={`${tdCls} text-right font-semibold`}>{formatPKR(c.total)}</td>
                  <td className={`${tdCls} w-1/5`}>
                    <ShareBar value={c.total} max={maxCategory} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>

      {/* ---------------- Staff revenue & commission ---------------- */}
      <section className={`${cardCls} overflow-x-auto`}>
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold">Staff Revenue &amp; Commission</h2>
          <p className="text-xs text-gray-500">
            Commission = net revenue (after discounts, before tax) × the rate set in{" "}
            <Link href="/staff" className="text-brand-dark underline">
              Staff
            </Link>
            .
          </p>
        </div>
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-xs uppercase text-gray-500">
            <tr>
              <th className={thCls}>Stylist / beautician</th>
              <th className={`${thCls} text-right`}>Services performed</th>
              <th className={`${thCls} text-right`}>Net revenue</th>
              <th className={`${thCls} text-right`}>Commission %</th>
              <th className={`${thCls} text-right`}>Commission payout</th>
            </tr>
          </thead>
          <tbody>
            {report.staff.length === 0 && (
              <tr>
                <td colSpan={5} className="px-3 py-8 text-center text-gray-400">
                  No sales in this period.
                </td>
              </tr>
            )}
            {report.staff.map((s) => (
              <tr key={s.staffId ?? "unassigned"} className="border-t border-gray-100">
                <td className={tdCls}>
                  <span className={`font-medium ${s.staffId ? "" : "italic text-gray-500"}`}>{s.name}</span>
                  {!s.isActive && (
                    <span className="ml-2 rounded bg-gray-100 px-1.5 py-0.5 text-[11px] text-gray-500">inactive</span>
                  )}
                  <span className="block text-xs text-gray-500">{s.role}</span>
                </td>
                <td className={`${tdCls} text-right`}>{s.servicesPerformed}</td>
                <td className={`${tdCls} text-right`}>{formatPKR(s.netRevenue)}</td>
                <td className={`${tdCls} text-right`}>{s.staffId ? `${s.commissionPct}%` : "—"}</td>
                <td className={`${tdCls} text-right font-semibold`}>{s.staffId ? formatPKR(s.commission) : "—"}</td>
              </tr>
            ))}
          </tbody>
          {report.staff.length > 0 && (
            <tfoot>
              <tr className="border-t-2 border-gray-200 font-semibold">
                <td className={tdCls}>Total</td>
                <td className={`${tdCls} text-right`}>{staffTotals.services}</td>
                <td className={`${tdCls} text-right`}>{formatPKR(staffTotals.net)}</td>
                <td />
                <td className={`${tdCls} text-right`}>{formatPKR(staffTotals.commission)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </section>

      {/* ---------------- Z-Report ---------------- */}
      {isDaily && drawer && (
        <section className={cardCls} aria-labelledby="z-heading">
          <h2 id="z-heading" className="mb-1 font-semibold">
            Daily Cash Drawer Closing (Z-Report)
          </h2>
          <p className="mb-4 text-xs text-gray-500">{range.label}</p>
          <ZReportForm
            key={range.from}
            date={range.from}
            dateLabel={formatDay(range.from)}
            cashSales={drawer.cashSales}
            cardAndDigitalSales={drawer.cardAndDigitalSales}
            closing={
              closing && {
                openingCash: closing.openingCash,
                cashSales: closing.cashSales,
                cardAndDigitalSales: closing.cardAndDigitalSales,
                actualCashCounted: closing.actualCashCounted,
                variance: closing.variance,
                notes: closing.notes,
                closedAtLabel: formatPkDateTime(closing.closedAt),
              }
            }
          />
        </section>
      )}
    </div>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-3">
      <p className="text-xs text-gray-500">{label}</p>
      <p className="mt-1 text-lg font-semibold">{value}</p>
      <p className="mt-0.5 text-[11px] text-gray-400">{hint}</p>
    </div>
  );
}

const SYNC_BADGES = [
  { key: "SYNCED", label: "Synced", cls: "bg-green-100 text-green-800" },
  { key: "PENDING", label: "Pending", cls: "bg-amber-100 text-amber-800" },
  { key: "FAILED", label: "Failed", cls: "bg-red-100 text-red-800" },
] as const;

function SyncRow({ label, counts }: { label: string; counts: FiscalSyncSummary["pra"] }) {
  const total = counts.SYNCED + counts.PENDING + counts.FAILED;
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="w-40 font-medium text-gray-700">{label}</span>
      {total === 0 ? (
        <span className="rounded bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-500">No invoices</span>
      ) : (
        SYNC_BADGES.map((b) => (
          <span
            key={b.key}
            className={`rounded px-2 py-0.5 text-xs font-medium ${counts[b.key] > 0 ? b.cls : "bg-gray-100 text-gray-400"}`}
          >
            {b.label} {counts[b.key].toLocaleString("en-PK")}
          </span>
        ))
      )}
    </div>
  );
}
