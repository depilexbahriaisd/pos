import type { NextRequest } from "next/server";
import { formatPkDateTime, resolveRange } from "@/lib/dates";
import { getItemizedLines, getSalesReport, getVoidedInvoices } from "@/lib/reports";
import { getSettings } from "@/lib/settings";
import { PAYMENT_LABELS } from "@/lib/types";

export const dynamic = "force-dynamic";

type Cell = string | number | null | undefined;

/** RFC 4180 quoting; text starting with = + - @ is neutralised so spreadsheets never run it as a formula. */
function cell(value: Cell): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return Number.isFinite(value) ? String(Math.round(value * 100) / 100) : "";
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const range = resolveRange({
    period: sp.get("period") ?? undefined,
    date: sp.get("date") ?? undefined,
    from: sp.get("from") ?? undefined,
    to: sp.get("to") ?? undefined,
  });

  const [report, lines, voided, settings] = await Promise.all([
    getSalesReport(range),
    getItemizedLines(range),
    getVoidedInvoices(range),
    getSettings(),
  ]);
  const k = report.kpis;

  const rows: Cell[][] = [
    [settings.branchName],
    ["Sales & Tax Report", range.label],
    ["Period", range.from, range.to],
    ["Generated", formatPkDateTime(new Date())],
    ["Note", "Completed invoices only. Voided invoices are listed separately and excluded from all totals."],
    [],
    ["SUMMARY"],
    ["Gross sales (before discounts)", k.grossSales],
    ["Total discounts", k.totalDiscounts],
    ["Net revenue (ex-tax)", k.netRevenue],
    [`PRA service tax (${settings.serviceTaxRate}%)`, k.praTax],
    [`FBR retail goods GST (${settings.goodsTaxRate}%)`, k.fbrTax],
    ["Total collected (incl. tax)", k.totalCollected],
    ["Total invoices", k.invoices],
    ["Average ticket size", k.averageTicket],
    [],
    ["PRA FILING RECONCILIATION"],
    ["Cash PRA tax payable (CASH invoices)", report.pra.cashPayable],
    ["Bank-withheld PRA tax (card / wallet / bank transfer invoices)", report.pra.bankWithheld],
    ["Total PRA service tax", report.pra.total],
    [],
    ["PAYMENT SPLIT"],
    ["Payment method", "Invoices", "Net revenue", "PRA tax", "FBR GST", "Total collected"],
    ...report.payments.map((p) => [PAYMENT_LABELS[p.method], p.invoices, p.netRevenue, p.praTax, p.fbrTax, p.total]),
    [],
    ["REVENUE BY CATEGORY"],
    ["Category", "Quantity", "Net revenue", "Tax", "Total"],
    ...report.categories.map((c) => [c.category, c.quantity, c.netRevenue, c.tax, c.total]),
    [],
    ["STAFF REVENUE & COMMISSION"],
    ["Staff", "Role", "Services performed", "Net revenue", "Commission %", "Commission payout"],
    ...report.staff.map((s) => [s.name, s.role, s.servicesPerformed, s.netRevenue, s.commissionPct, s.commission]),
    [],
    ["ITEMISED SALES"],
    [
      "Date",
      "Invoice #",
      "Client",
      "Client phone",
      "Payment method",
      "Item code",
      "Item",
      "Category",
      "Type",
      "Stylist",
      "Qty",
      "Unit price",
      "Discount",
      "Taxable amount",
      "Tax authority",
      "Tax rate %",
      "Tax amount",
      "Line total",
      "PRA invoice #",
      "FBR invoice #",
    ],
    ...lines.map((l) => [
      formatPkDateTime(l.invoice.createdAt),
      l.invoice.invoiceNumber,
      l.invoice.client?.name ?? "Walk-in",
      l.invoice.client?.phone ?? "",
      PAYMENT_LABELS[l.invoice.paymentMethod],
      l.itemCode,
      l.itemName,
      l.serviceItem.category,
      l.itemType === "SERVICE" ? "Service" : "Retail product",
      l.staff?.name ?? "",
      l.quantity,
      l.unitPrice,
      l.lineDiscount,
      l.taxableAmount,
      l.taxAuthority,
      l.taxRate,
      l.taxAmount,
      l.lineTotal,
      l.invoice.praInvoiceNumber ?? "",
      l.invoice.fbrInvoiceNumber ?? "",
    ]),
    [],
    ["VOIDED INVOICES (excluded from totals)"],
    ["Date", "Invoice #", "Payment method", "Original total", "Credit note #", "Voided at", "Reason"],
    ...voided.map((v) => [
      formatPkDateTime(v.createdAt),
      v.invoiceNumber,
      PAYMENT_LABELS[v.paymentMethod],
      v.grandTotal,
      v.creditNoteNumber ?? "",
      v.voidedAt ? formatPkDateTime(v.voidedAt) : "",
      v.voidReason ?? "",
    ]),
  ];

  // BOM so Excel opens the file as UTF-8.
  const body = `\uFEFF${rows.map((r) => r.map(cell).join(",")).join("\r\n")}\r\n`;
  const filename = `depilex-p7-sales-${range.from}${range.to !== range.from ? `_to_${range.to}` : ""}.csv`;
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
