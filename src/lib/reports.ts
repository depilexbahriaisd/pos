import "server-only";
import { Prisma, type PaymentMethod, type SyncStatus } from "@prisma/client";
import { prisma } from "./prisma";
import { addDays, pkDayStart, type ReportRange } from "./dates";
import { roundPKR } from "./pricing-tax";
import { sortCategories } from "./types";

/**
 * Sales & tax reporting. Every figure counts COMPLETED invoices only —
 * voided invoices are reported separately and never add to revenue or tax.
 * Aggregation happens in PostgreSQL so yearly reports stay fast.
 */

export const PAYMENT_METHODS: PaymentMethod[] = ["CASH", "CARD", "JAZZCASH_EASYPAISA", "BANK_TRANSFER"];
const HOUR_MS = 3_600_000;

export interface PaymentRow {
  method: PaymentMethod;
  invoices: number;
  netRevenue: number;
  praTax: number;
  fbrTax: number;
  total: number;
}

export interface CategoryRow {
  category: string;
  quantity: number;
  netRevenue: number;
  tax: number;
  total: number;
}

export interface StaffRow {
  staffId: string | null;
  name: string;
  role: string;
  isActive: boolean;
  servicesPerformed: number;
  netRevenue: number;
  commissionPct: number;
  commission: number;
}

export interface TrendPoint {
  label: string;
  title: string;
  total: number;
  invoices: number;
}

export interface SalesReport {
  kpis: {
    grossSales: number;
    totalDiscounts: number;
    netRevenue: number;
    praTax: number;
    fbrTax: number;
    totalCollected: number;
    invoices: number;
    averageTicket: number;
  };
  pra: { cashPayable: number; bankWithheld: number; total: number; cashInvoices: number; nonCashInvoices: number };
  payments: PaymentRow[];
  categories: CategoryRow[];
  staff: StaffRow[];
  trend: { unit: "hour" | "day" | "month"; points: TrendPoint[] };
  voided: { count: number; total: number };
}

/** "YYYY-MM-DD HH:mm:ss.SSS" in UTC, for comparison with timestamp columns. */
function utcLiteral(d: Date): string {
  return d.toISOString().slice(0, 23).replace("T", " ");
}

function inRange(range: Pick<ReportRange, "start" | "end">) {
  return { status: "COMPLETED" as const, createdAt: { gte: range.start, lt: range.end } };
}

export async function getSalesReport(range: ReportRange): Promise<SalesReport> {
  const days = Math.round((range.end.getTime() - range.start.getTime()) / (24 * HOUR_MS));
  const unit: "hour" | "day" | "month" = days <= 1 ? "hour" : days <= 62 ? "day" : "month";

  // createdAt is a UTC "timestamp without time zone" column. Raw queries compare it with
  // explicit UTC literals so the result never depends on the database session time zone.
  const from = utcLiteral(range.start);
  const to = utcLiteral(range.end);

  const [byPayment, voided, categoryRows, staffRows, staffList, trendRows] = await Promise.all([
    prisma.invoice.groupBy({
      by: ["paymentMethod"],
      where: inRange(range),
      _count: { _all: true },
      _sum: {
        grossItemsAmount: true,
        itemDiscountsTotal: true,
        billDiscountAmount: true,
        netTaxableServices: true,
        netTaxableGoods: true,
        praServiceTaxAmount: true,
        fbrGoodsTaxAmount: true,
        grandTotal: true,
      },
    }),
    prisma.invoice.aggregate({
      where: { status: "VOIDED", createdAt: { gte: range.start, lt: range.end } },
      _count: { _all: true },
      _sum: { grandTotal: true },
    }),
    prisma.$queryRaw<{ category: string; quantity: number; net: number; tax: number; total: number }[]>(Prisma.sql`
      SELECT s."category" AS category,
             SUM(l."quantity")::int AS quantity,
             SUM(l."taxableAmount")::float8 AS net,
             SUM(l."taxAmount")::float8 AS tax,
             SUM(l."lineTotal")::float8 AS total
      FROM "InvoiceLineItem" l
      JOIN "Invoice" i ON i."id" = l."invoiceId"
      JOIN "ServiceItem" s ON s."id" = l."serviceItemId"
      WHERE i."status" = 'COMPLETED' AND i."createdAt" >= ${from}::timestamp AND i."createdAt" < ${to}::timestamp
      GROUP BY s."category"`),
    prisma.$queryRaw<{ staffId: string | null; services: number; net: number }[]>(Prisma.sql`
      SELECT l."staffId" AS "staffId",
             SUM(CASE WHEN l."itemType" = 'SERVICE' THEN l."quantity" ELSE 0 END)::int AS services,
             SUM(l."taxableAmount")::float8 AS net
      FROM "InvoiceLineItem" l
      JOIN "Invoice" i ON i."id" = l."invoiceId"
      WHERE i."status" = 'COMPLETED' AND i."createdAt" >= ${from}::timestamp AND i."createdAt" < ${to}::timestamp
      GROUP BY l."staffId"`),
    prisma.staff.findMany({ orderBy: { name: "asc" } }),
    // createdAt is stored in UTC; shift by +5h to bucket on Pakistan time.
    prisma.$queryRaw<{ bucket: string; total: number; invoices: number }[]>(Prisma.sql`
      SELECT to_char(date_trunc(${unit}, i."createdAt" + interval '5 hours'), 'YYYY-MM-DD"T"HH24') AS bucket,
             SUM(i."grandTotal")::float8 AS total,
             COUNT(*)::int AS invoices
      FROM "Invoice" i
      WHERE i."status" = 'COMPLETED' AND i."createdAt" >= ${from}::timestamp AND i."createdAt" < ${to}::timestamp
      GROUP BY 1`),
  ]);

  // ---- Payment split & KPIs ----
  const payments: PaymentRow[] = PAYMENT_METHODS.map((method) => {
    const g = byPayment.find((r) => r.paymentMethod === method);
    return {
      method,
      invoices: g?._count._all ?? 0,
      netRevenue: roundPKR((g?._sum.netTaxableServices ?? 0) + (g?._sum.netTaxableGoods ?? 0)),
      praTax: roundPKR(g?._sum.praServiceTaxAmount ?? 0),
      fbrTax: roundPKR(g?._sum.fbrGoodsTaxAmount ?? 0),
      total: roundPKR(g?._sum.grandTotal ?? 0),
    };
  });
  const sumBy = (f: (g: (typeof byPayment)[number]) => number | null) => roundPKR(byPayment.reduce((a, g) => a + (f(g) ?? 0), 0));
  const invoices = byPayment.reduce((a, g) => a + g._count._all, 0);
  const totalCollected = sumBy((g) => g._sum.grandTotal);
  const praTax = sumBy((g) => g._sum.praServiceTaxAmount);
  const cash = payments.find((p) => p.method === "CASH")!;

  // ---- Staff revenue & commission ----
  const staffById = new Map(staffList.map((s) => [s.id, s]));
  const staff: StaffRow[] = staffRows
    .map((r) => {
      const s = r.staffId ? staffById.get(r.staffId) : undefined;
      const commissionPct = s?.commissionPct ?? 0;
      return {
        staffId: s ? s.id : null,
        name: s?.name ?? "Unassigned",
        role: s?.role ?? "No stylist selected at checkout",
        isActive: s?.isActive ?? true,
        servicesPerformed: r.services,
        netRevenue: roundPKR(r.net),
        commissionPct,
        commission: roundPKR((r.net * commissionPct) / 100),
      };
    })
    .sort((a, b) => Number(a.staffId === null) - Number(b.staffId === null) || b.netRevenue - a.netRevenue);

  // ---- Categories in the salon's usual order ----
  const order = sortCategories(categoryRows.map((c) => c.category));
  const categories: CategoryRow[] = order.map((name) => {
    const c = categoryRows.find((r) => r.category === name)!;
    return { category: name, quantity: c.quantity, netRevenue: roundPKR(c.net), tax: roundPKR(c.tax), total: roundPKR(c.total) };
  });

  return {
    kpis: {
      grossSales: sumBy((g) => g._sum.grossItemsAmount),
      totalDiscounts: roundPKR(sumBy((g) => g._sum.itemDiscountsTotal) + sumBy((g) => g._sum.billDiscountAmount)),
      netRevenue: roundPKR(sumBy((g) => g._sum.netTaxableServices) + sumBy((g) => g._sum.netTaxableGoods)),
      praTax,
      fbrTax: sumBy((g) => g._sum.fbrGoodsTaxAmount),
      totalCollected,
      invoices,
      averageTicket: invoices ? roundPKR(totalCollected / invoices) : 0,
    },
    pra: {
      cashPayable: cash.praTax,
      bankWithheld: roundPKR(praTax - cash.praTax),
      total: praTax,
      cashInvoices: cash.invoices,
      nonCashInvoices: invoices - cash.invoices,
    },
    payments,
    categories,
    staff,
    trend: { unit, points: buildTrend(range, unit, trendRows) },
    voided: { count: voided._count._all, total: roundPKR(voided._sum.grandTotal ?? 0) },
  };
}

/** Fill every bucket in the range (including empty ones) so the chart has a true time axis. */
function buildTrend(
  range: ReportRange,
  unit: "hour" | "day" | "month",
  rows: { bucket: string; total: number; invoices: number }[],
): TrendPoint[] {
  // Buckets are Pakistan wall-clock time formatted as "YYYY-MM-DDTHH".
  const key = (bucket: string) => bucket.slice(0, unit === "hour" ? 13 : unit === "day" ? 10 : 7);
  const byKey = new Map(rows.map((r) => [key(r.bucket), r]));
  const points: TrendPoint[] = [];
  const push = (k: string, label: string, title: string) => {
    const r = byKey.get(k);
    points.push({ label, title, total: roundPKR(r?.total ?? 0), invoices: r?.invoices ?? 0 });
  };

  if (unit === "hour") {
    for (let h = 0; h < 24; h++) {
      const hh = String(h).padStart(2, "0");
      const twelve = `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? "am" : "pm"}`;
      push(`${range.from}T${hh}`, twelve, `${twelve} – ${hh}:59`);
    }
  } else if (unit === "day") {
    for (let d = range.from; d <= range.to; d = addDays(d, 1)) {
      const date = new Date(`${d}T00:00:00Z`);
      push(
        d,
        String(date.getUTCDate()),
        date.toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }),
      );
    }
  } else {
    for (let m = range.from.slice(0, 7); m <= range.to.slice(0, 7); ) {
      const date = new Date(`${m}-01T00:00:00Z`);
      push(
        m,
        date.toLocaleDateString("en-GB", { timeZone: "UTC", month: "short" }),
        date.toLocaleDateString("en-GB", { timeZone: "UTC", month: "long", year: "numeric" }),
      );
      date.setUTCMonth(date.getUTCMonth() + 1);
      m = date.toISOString().slice(0, 7);
    }
  }
  return points;
}

export interface FiscalSyncSummary {
  /** Completed invoices in the period by reporting status (NOT_APPLICABLE left out). */
  pra: Record<Exclude<SyncStatus, "NOT_APPLICABLE">, number>;
  fbr: Record<Exclude<SyncStatus, "NOT_APPLICABLE">, number>;
  /** Voided invoices whose PRA credit note has not gone through yet. */
  creditNotesWaiting: number;
}

/** How many of the period's invoices have reached PRA / FBR. */
export async function getFiscalSyncSummary(range: ReportRange): Promise<FiscalSyncSummary> {
  const [pra, fbr, creditNotesWaiting] = await Promise.all([
    prisma.invoice.groupBy({ by: ["praStatus"], where: inRange(range), _count: { _all: true } }),
    prisma.invoice.groupBy({ by: ["fbrStatus"], where: inRange(range), _count: { _all: true } }),
    prisma.invoice.count({
      where: {
        status: "VOIDED",
        createdAt: { gte: range.start, lt: range.end },
        praCreditStatus: { in: ["PENDING", "FAILED"] },
      },
    }),
  ]);
  const tally = (rows: { status: SyncStatus; count: number }[]) => {
    const of = (s: SyncStatus) => rows.find((r) => r.status === s)?.count ?? 0;
    return { SYNCED: of("SYNCED"), PENDING: of("PENDING"), FAILED: of("FAILED") };
  };
  return {
    pra: tally(pra.map((r) => ({ status: r.praStatus, count: r._count._all }))),
    fbr: tally(fbr.map((r) => ({ status: r.fbrStatus, count: r._count._all }))),
    creditNotesWaiting,
  };
}

/** Cash vs non-cash takings for one business day (completed invoices only). */
export async function getDrawerTotals(date: string): Promise<{ cashSales: number; cardAndDigitalSales: number }> {
  const start = pkDayStart(date);
  const rows = await prisma.invoice.groupBy({
    by: ["paymentMethod"],
    where: inRange({ start, end: pkDayStart(addDays(date, 1)) }),
    _sum: { grandTotal: true },
  });
  const cashSales = roundPKR(rows.find((r) => r.paymentMethod === "CASH")?._sum.grandTotal ?? 0);
  const all = roundPKR(rows.reduce((a, r) => a + (r._sum.grandTotal ?? 0), 0));
  return { cashSales, cardAndDigitalSales: roundPKR(all - cashSales) };
}

/** Itemised sales lines for the CSV export. */
export function getItemizedLines(range: ReportRange) {
  return prisma.invoiceLineItem.findMany({
    where: { invoice: inRange(range) },
    orderBy: [{ invoice: { createdAt: "asc" } }, { id: "asc" }],
    select: {
      itemCode: true,
      itemName: true,
      itemType: true,
      quantity: true,
      unitPrice: true,
      lineDiscount: true,
      taxableAmount: true,
      taxAuthority: true,
      taxRate: true,
      taxAmount: true,
      lineTotal: true,
      staff: { select: { name: true } },
      serviceItem: { select: { category: true } },
      invoice: {
        select: {
          invoiceNumber: true,
          createdAt: true,
          paymentMethod: true,
          praInvoiceNumber: true,
          fbrInvoiceNumber: true,
          client: { select: { name: true, phone: true } },
        },
      },
    },
  });
}

export function getVoidedInvoices(range: ReportRange) {
  return prisma.invoice.findMany({
    where: { status: "VOIDED", createdAt: { gte: range.start, lt: range.end } },
    orderBy: { createdAt: "asc" },
    select: {
      invoiceNumber: true,
      createdAt: true,
      paymentMethod: true,
      grandTotal: true,
      creditNoteNumber: true,
      voidedAt: true,
      voidReason: true,
    },
  });
}
