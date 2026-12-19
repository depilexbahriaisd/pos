import { jsPDF } from "jspdf";
import autoTable, { type RowInput, type UserOptions } from "jspdf-autotable";
import type { TaxSettings } from "@prisma/client";
import { formatPkDateTime, type ReportRange } from "./dates";
import { formatPKR } from "./pricing-tax";
import type { FiscalSyncSummary, getItemizedLines, getSalesReport, getVoidedInvoices } from "./reports";
import { PAYMENT_LABELS } from "./types";

/**
 * A4 "Sales & Tax Report" PDF for /reports/export/pdf. Pure: the route loads
 * the data, this only draws it.
 */
export interface SalesReportPdfInput {
  range: ReportRange;
  report: Awaited<ReturnType<typeof getSalesReport>>;
  sync: FiscalSyncSummary;
  lines: Awaited<ReturnType<typeof getItemizedLines>>;
  voided: Awaited<ReturnType<typeof getVoidedInvoices>>;
  settings: Pick<
    TaxSettings,
    "branchName" | "branchAddress" | "pnTnNumber" | "ntnNumber" | "praPosId" | "serviceTaxRate" | "goodsTaxRate"
  >;
  logo: Uint8Array | null;
}

/* Depilex palette (globals.css). */
const BRAND: [number, number, number] = [124, 179, 66]; // #7cb342
const BRAND_DARK: [number, number, number] = [85, 139, 47]; // #558b2f
const BRAND_LIGHT: [number, number, number] = [241, 248, 233]; // #f1f8e9
const GREY: [number, number, number] = [107, 114, 128];
const TEXT: [number, number, number] = [17, 24, 39];

/* Shown when the setting is empty. */
const FALLBACK = { pntn: "P9272578-4", ntn: "9272578-4", posId: "204845" };

const MARGIN = 14;
const money = (n: number) => formatPKR(n).replace("Rs. ", "");

/** jsPDF's built-in fonts only cover Latin-1: swap typographic dashes for plain ones. */
const latin = (s: string) => s.replace(/[\u2012-\u2015]/g, "-").replace(/[^\x20-\x7E\xA0-\xFF]/g, "");

export function buildSalesReportPdf({ range, report, sync, lines, voided, settings, logo }: SalesReportPdfInput): ArrayBuffer {
  const k = report.kpis;

  const doc = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const contentW = pageW - MARGIN * 2;
  doc.setProperties({ title: latin(`Sales & Tax Report - ${range.label}`), creator: "Depilex POS" });

  /* ---------------- Header ---------------- */
  let y = MARGIN;
  if (logo) {
    try {
      doc.addImage(logo, "PNG", MARGIN, y, 18, 18);
    } catch {
      /* unreadable image: header without logo */
    }
  }
  const textX = logo ? MARGIN + 22 : MARGIN;
  doc.setTextColor(...TEXT);
  doc.setFont("helvetica", "bold").setFontSize(13);
  doc.text(latin(settings.branchName), textX, y + 5);
  doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(...GREY);
  doc.text(latin(settings.branchAddress), textX, y + 10);
  doc.text(
    latin(
      `PNTN: ${settings.pnTnNumber || FALLBACK.pntn}  |  NTN: ${settings.ntnNumber || FALLBACK.ntn}  |  PRA POS ID: ${
        settings.praPosId || FALLBACK.posId
      }`,
    ),
    textX,
    y + 15,
  );
  y += 22;
  doc.setDrawColor(...BRAND).setLineWidth(0.8).line(MARGIN, y, pageW - MARGIN, y);
  y += 7;

  doc.setFont("helvetica", "bold").setFontSize(15).setTextColor(...BRAND_DARK);
  doc.text("Sales & Tax Report", MARGIN, y);
  doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(...GREY);
  doc.text(latin(`Generated ${formatPkDateTime(new Date())}`), pageW - MARGIN, y, { align: "right" });
  y += 5.5;
  doc.setFont("helvetica", "bold").setFontSize(10.5).setTextColor(...TEXT);
  doc.text(latin(range.label), MARGIN, y);
  doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(...GREY);
  doc.text(range.from === range.to ? range.from : `${range.from} to ${range.to}`, pageW - MARGIN, y, { align: "right" });
  y += 6;

  /* ---------------- KPI grid (4 x 2) ---------------- */
  const kpis: [string, string][] = [
    ["Gross Sales", money(k.grossSales)],
    ["Net Revenue (ex-tax)", money(k.netRevenue)],
    ["Total Discounts", money(k.totalDiscounts)],
    ["Total Collected", money(k.totalCollected)],
    [`PRA Service Tax (${settings.serviceTaxRate}%)`, money(k.praTax)],
    [`FBR Retail Goods GST (${settings.goodsTaxRate}%)`, money(k.fbrTax)],
    ["Total Invoices", k.invoices.toLocaleString("en-PK")],
    ["Average Ticket Size", money(k.averageTicket)],
  ];
  const gap = 3;
  const boxW = (contentW - gap * 3) / 4;
  const boxH = 15;
  kpis.forEach(([label, value], i) => {
    const bx = MARGIN + (i % 4) * (boxW + gap);
    const by = y + Math.floor(i / 4) * (boxH + gap);
    doc.setFillColor(...BRAND_LIGHT).setDrawColor(...BRAND).setLineWidth(0.25);
    doc.roundedRect(bx, by, boxW, boxH, 1.5, 1.5, "FD");
    doc.setFont("helvetica", "normal").setFontSize(7.5).setTextColor(...GREY);
    doc.text(latin(label), bx + 2.5, by + 5);
    doc.setFont("helvetica", "bold").setFontSize(11).setTextColor(...TEXT);
    doc.text(i === 6 ? value : `Rs. ${value}`, bx + 2.5, by + 11.5);
  });
  y += boxH * 2 + gap + 4;

  if (report.voided.count > 0) {
    doc.setFont("helvetica", "italic").setFontSize(8).setTextColor(146, 64, 14);
    doc.text(
      `${report.voided.count} voided invoice(s) worth Rs. ${money(report.voided.total)} are excluded from every figure in this report.`,
      MARGIN,
      y,
    );
    y += 5;
  }

  /* ---------------- Tables ---------------- */
  const base: Partial<UserOptions> = {
    margin: { left: MARGIN, right: MARGIN, top: 16, bottom: 14 },
    theme: "grid",
    styles: { font: "helvetica", fontSize: 8, cellPadding: 1.6, textColor: TEXT, lineColor: [220, 225, 215], lineWidth: 0.2 },
    headStyles: { fillColor: BRAND_DARK, textColor: 255, fontStyle: "bold" },
    footStyles: { fillColor: BRAND_LIGHT, textColor: TEXT, fontStyle: "bold" },
    alternateRowStyles: { fillColor: [250, 252, 248] },
    // Header and total cells follow their column's alignment (columnStyles only reach the body).
    didParseCell: (data) => {
      const cs = data.table.styles.columnStyles[data.column.index];
      if (data.section !== "body" && cs?.halign === "right" && data.cell.colSpan === 1) data.cell.styles.halign = "right";
    },
  };

  const section = (title: string) => {
    const lastY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY;
    let sy = lastY !== undefined && lastY >= y ? lastY + 8 : y + 4;
    if (sy > pageH - 40) {
      doc.addPage();
      sy = 20;
    }
    doc.setFont("helvetica", "bold").setFontSize(10.5).setTextColor(...BRAND_DARK);
    doc.text(title, MARGIN, sy);
    y = sy + 2;
    return y;
  };
  const right = { halign: "right" } as const;

  // Tax authority sync status
  section("Tax Authority Sync Status");
  const syncRow = (label: string, c: typeof sync.pra): RowInput => [label, c.SYNCED, c.PENDING, c.FAILED, c.SYNCED + c.PENDING + c.FAILED];
  autoTable(doc, {
    ...base,
    startY: y,
    head: [["Authority", "Synced", "Pending", "Failed", "Total"]],
    body: [syncRow("PRA (services)", sync.pra), syncRow("FBR (retail goods)", sync.fbr)],
    columnStyles: { 1: right, 2: right, 3: right, 4: right },
  });
  if (sync.creditNotesWaiting > 0) {
    const fy = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 4;
    doc.setFont("helvetica", "italic").setFontSize(8).setTextColor(185, 28, 28);
    doc.text(`${sync.creditNotesWaiting} voided invoice(s) still have a PRA credit note waiting to be sent.`, MARGIN, fy);
    y = fy + 4;
  }

  // PRA filing reconciliation
  section("PRA Filing Reconciliation");
  autoTable(doc, {
    ...base,
    startY: y,
    head: [["", "Invoices", "PRA tax (Rs.)"]],
    body: [
      ["Cash PRA tax payable (cash invoices)", report.pra.cashInvoices, money(report.pra.cashPayable)],
      ["Bank-withheld PRA tax (card / wallet / bank transfer)", report.pra.nonCashInvoices, money(report.pra.bankWithheld)],
    ],
    foot: [[`Total PRA service tax (${settings.serviceTaxRate}%)`, report.pra.cashInvoices + report.pra.nonCashInvoices, money(report.pra.total)]],
    columnStyles: { 1: right, 2: right },
  });

  // Payment method
  section("Revenue & Tax by Payment Method");
  autoTable(doc, {
    ...base,
    startY: y,
    head: [["Method", "Invoices", "Net revenue", "PRA tax", "FBR GST", "Total"]],
    body: report.payments.map((p) => [PAYMENT_LABELS[p.method], p.invoices, money(p.netRevenue), money(p.praTax), money(p.fbrTax), money(p.total)]),
    foot: [["Total", k.invoices, money(k.netRevenue), money(k.praTax), money(k.fbrTax), money(k.totalCollected)]],
    columnStyles: { 1: right, 2: right, 3: right, 4: right, 5: right },
  });

  // Category
  section("Revenue by Service Category");
  autoTable(doc, {
    ...base,
    startY: y,
    head: [["Category", "Qty", "Net revenue", "Tax", "Total"]],
    body: report.categories.length
      ? report.categories.map((c) => [latin(c.category), c.quantity, money(c.netRevenue), money(c.tax), money(c.total)])
      : [[{ content: "No sales in this period.", colSpan: 5, styles: { halign: "center", textColor: GREY } }]],
    columnStyles: { 1: right, 2: right, 3: right, 4: right },
  });

  // Staff
  if (report.staff.length > 0) {
    section("Staff Revenue & Commission");
    autoTable(doc, {
      ...base,
      startY: y,
      head: [["Stylist / beautician", "Role", "Services", "Net revenue", "Commission %", "Payout"]],
      body: report.staff.map((s) => [
        latin(s.name),
        latin(s.role),
        s.servicesPerformed,
        money(s.netRevenue),
        s.staffId ? `${s.commissionPct}%` : "-",
        s.staffId ? money(s.commission) : "-",
      ]),
      columnStyles: { 2: right, 3: right, 4: right, 5: right },
    });
  }

  // Itemised sales
  section(`Itemised Sales (${lines.length} line${lines.length === 1 ? "" : "s"})`);
  autoTable(doc, {
    ...base,
    startY: y,
    styles: { ...base.styles, fontSize: 7, cellPadding: 1.2 },
    head: [["Date", "Invoice #", "Client", "Item", "Stylist", "Qty", "Disc.", "Taxable", "Tax", "Total", "Pay"]],
    body: lines.length
      ? lines.map((l) => [
          formatPkDateTime(l.invoice.createdAt),
          l.invoice.invoiceNumber,
          latin(l.invoice.client?.name ?? "Walk-in"),
          latin(`${l.itemName} [${l.itemCode}]`),
          latin(l.staff?.name ?? ""),
          l.quantity,
          l.lineDiscount > 0 ? money(l.lineDiscount) : "",
          money(l.taxableAmount),
          `${money(l.taxAmount)} ${l.taxAuthority}`,
          money(l.lineTotal),
          PAYMENT_LABELS[l.invoice.paymentMethod],
        ])
      : [[{ content: "No sales in this period.", colSpan: 11, styles: { halign: "center", textColor: GREY } }]],
    foot: lines.length
      ? [
          [
            { content: "Total", colSpan: 5 },
            { content: String(lines.reduce((a, l) => a + l.quantity, 0)), styles: right },
            { content: money(k.totalDiscounts), styles: right },
            { content: money(k.netRevenue), styles: right },
            { content: money(k.praTax + k.fbrTax), styles: right },
            { content: money(k.totalCollected), styles: right },
            "",
          ],
        ]
      : undefined,
    showFoot: "lastPage",
    columnStyles: {
      0: { cellWidth: 22 },
      1: { cellWidth: 20 },
      2: { cellWidth: 20 },
      3: { cellWidth: "auto" },
      4: { cellWidth: 15 },
      5: { cellWidth: 8, halign: "right" },
      6: { cellWidth: 12, halign: "right" },
      7: { cellWidth: 15, halign: "right" },
      8: { cellWidth: 17, halign: "right" },
      9: { cellWidth: 15, halign: "right" },
      10: { cellWidth: 14 },
    },
  });

  // Voided
  if (voided.length > 0) {
    section("Voided Invoices (excluded from totals)");
    autoTable(doc, {
      ...base,
      startY: y,
      head: [["Date", "Invoice #", "Payment", "Original total", "Credit note #", "Reason"]],
      body: voided.map((v) => [
        formatPkDateTime(v.createdAt),
        v.invoiceNumber,
        PAYMENT_LABELS[v.paymentMethod],
        money(v.grandTotal),
        v.creditNoteNumber ?? "",
        latin(v.voidReason ?? ""),
      ]),
      columnStyles: { 3: right },
    });
  }

  /* ---------------- Running header / footer on every page ---------------- */
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setDrawColor(...BRAND).setLineWidth(0.3).line(MARGIN, pageH - 10, pageW - MARGIN, pageH - 10);
    doc.setFont("helvetica", "normal").setFontSize(7.5).setTextColor(...GREY);
    doc.text(latin(`${settings.branchName} - Sales & Tax Report - ${range.label}`), MARGIN, pageH - 6);
    doc.text(`Page ${p} of ${pages}`, pageW - MARGIN, pageH - 6, { align: "right" });
    if (p > 1) {
      doc.setFont("helvetica", "bold").setTextColor(...BRAND_DARK);
      doc.text(latin(`Sales & Tax Report - ${range.label}`), MARGIN, 10);
    }
  }

  return doc.output("arraybuffer");
}
