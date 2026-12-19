import "server-only";
import type { Invoice, InvoiceLineItem, PaymentMethod, SyncStatus, TaxSettings } from "@prisma/client";
import { prisma } from "./prisma";
import { fromPaisa, toPaisa } from "./pricing-tax";
import {
  FISCAL_TIMEOUT_MS,
  localSfdUrlProblem,
  parseFbrDiResponse,
  parsePraResponse,
  type FiscalDocumentKind,
  type LocalSfdJob,
  type LocalSfdReport,
  type ParsedFiscalResponse,
} from "./fiscal-response";

/**
 * Real-time invoice reporting.
 *
 * PRA (Punjab, services) — the "PostData" invoice model from the PRA POS Component
 * & eIMS user manual. Two routes, chosen by TaxSettings.praSubmissionMode:
 *   CLOUD_API         this server posts to praApiUrl (Bearer token + POSID header).
 *   LOCAL_SFD_BRIDGE  the browser on the reception PC posts the same model to the
 *                     PRA Software Fiscal Device (praLocalSfdUrl) and reports the
 *                     answer to PATCH /api/invoices/[id]/fiscal-sync. A cloud
 *                     server cannot reach "localhost" on the reception PC.
 * A voided invoice that had been reported is followed by a credit invoice:
 * InvoiceType 3, the credit note number as USIN, the original number as RefUSIN.
 *
 * FBR (federal, retail goods) — Digital Invoicing API, retail lines only.
 * It has no credit note document, so a voided retail sale that was already
 * reported has to be adjusted in the FBR portal.
 */

/** PRA InvoiceType: 1 = New, 2 = Debit, 3 = Credit (return / cancelled invoice). */
const PRA_INVOICE_TYPE = { SALE: 1, CREDIT: 3 } as const;

/** PRA PaymentMode: 1 Cash, 2 Card, 3 Gift Voucher, 4 Loyalty Card, 5 Mixed, 6 Cheque. */
const PRA_PAYMENT_MODE: Record<PaymentMethod, number> = {
  CASH: 1,
  CARD: 2,
  JAZZCASH_EASYPAISA: 5,
  BANK_TRANSFER: 5,
};

const FBR_DI_URLS = {
  SANDBOX: "https://gw.fbr.gov.pk/di_data/v1/di/postinvoicedata_sb",
  PRODUCTION: "https://gw.fbr.gov.pk/di_data/v1/di/postinvoicedata",
} as const;

/** Sandbox test scenario: goods at standard rate sold to end consumers by a retailer. */
const FBR_SANDBOX_SCENARIO = "SN026";

type FiscalLine = InvoiceLineItem & { serviceItem: { pctOrHsCode: string } };
type InvoiceWithLines = Invoice & { lineItems: FiscalLine[] };
type Buyer = { name: string; phone: string };

interface SyncOutcome {
  status: SyncStatus;
  fiscalNumber: string | null;
  qrPayload: string | null;
  log: string;
}

const stamp = () => `[${new Date().toISOString()}]`;
const pending = (message: string): SyncOutcome => ({
  status: "PENDING",
  fiscalNumber: null,
  qrPayload: null,
  log: `${stamp()} ${message}`,
});
const due = (s: SyncStatus) => s === "PENDING" || s === "FAILED";
const appendLog = (prev: string | null, entry: string) => `${prev ? `${prev}\n` : ""}${entry}`.slice(-6000);

/**
 * "YYYY-MM-DDTHH:mm:ss" in Pakistan time, no offset suffix: ISO 8601 that
 * ASP.NET Core (System.Text.Json) binds to System.DateTime. A space instead
 * of the "T" fails model binding on the PRA SFD with HTTP 400.
 */
function pkDateTime(d: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23", // never "24" at midnight
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}:${get("second")}`;
}

/* ------------------------------------------------------------------ PRA */

const PRA_DEFAULT_BUYER = "Walk in Customer";

/** PRA rejects buyer names with anything but letters and spaces ("Walk-in" → "Walk in"). */
function praBuyerName(name: string): string {
  const clean = name.replace(/[^A-Za-z ]+/g, " ").replace(/ {2,}/g, " ").trim();
  return clean || PRA_DEFAULT_BUYER;
}

/** PRA wants the PCT/HS code as digits only ("9810.0000" → "98100000"). */
const praPctCode = (code: string | null): string => (code ?? "").replace(/\D/g, "");

/**
 * How the PRA POS Component checks an item:
 *   line value  = SaleValue × Quantity        (SaleValue is per unit)
 *   TaxCharged  = round(line value × TaxRate)
 *   TotalAmount = line value + TaxCharged − Discount
 *   TotalSaleValue = Σ SaleValue × Quantity
 * It charges tax before the discount, but tax belongs on the discounted value,
 * so the discount is folded into the price and sent as 0.
 *
 * The per-unit value is chosen so line value + tax lands on what the client
 * paid for the line. Not every amount can be hit (q × u + round(q × u × rate)
 * moves in steps of about q paisa); the nearest is used, so a line can be
 * reported a paisa or so off what was paid while staying consistent for PRA.
 * Everything is summed in paisa so the bill totals equal the item sums exactly.
 */
function praItemAmounts(l: FiscalLine) {
  const qty = Math.max(1, l.quantity);
  const paid = toPaisa(l.lineTotal);
  const taxOn = (lineValue: number) => Math.round((lineValue * l.taxRate) / 100);
  const guess = Math.round((paid * 100) / ((100 + l.taxRate) * qty));
  let unit = guess;
  let best = Infinity;
  for (let d = -3; d <= 3; d++) {
    const u = guess + d;
    if (u < 0) continue;
    const gap = Math.abs(qty * u + taxOn(qty * u) - paid);
    if (gap < best || (gap === best && Math.abs(d) < Math.abs(unit - guess))) {
      best = gap;
      unit = u;
    }
  }
  const lineValue = qty * unit;
  const tax = taxOn(lineValue);
  return { line: l, quantity: qty, unit, lineValue, tax, discount: 0, total: lineValue + tax };
}

function praAmounts(lines: FiscalLine[]) {
  const items = lines.map(praItemAmounts);
  const total = (pick: (i: (typeof items)[number]) => number) => items.reduce((a, i) => a + pick(i), 0);
  return {
    items,
    quantity: total((i) => i.quantity),
    saleValue: total((i) => i.lineValue),
    tax: total((i) => i.tax),
    discount: total((i) => i.discount),
    bill: total((i) => i.total),
  };
}

function buildPraPayload(invoice: InvoiceWithLines, lines: FiscalLine[], posId: string, buyer: Buyer, kind: FiscalDocumentKind) {
  const isCredit = kind === "CREDIT";
  const refUsin = isCredit ? invoice.invoiceNumber : null;
  const amounts = praAmounts(lines);
  return {
    InvoiceNumber: "",
    POSID: Number(posId),
    USIN: isCredit ? (invoice.creditNoteNumber ?? `CN-${invoice.invoiceNumber}`) : invoice.invoiceNumber,
    DateTime: pkDateTime(isCredit ? (invoice.voidedAt ?? new Date()) : invoice.createdAt),
    BuyerPNTN: "",
    BuyerCNIC: "",
    BuyerName: praBuyerName(buyer.name),
    BuyerPhoneNumber: buyer.phone,
    TotalBillAmount: fromPaisa(amounts.bill),
    TotalQuantity: amounts.quantity,
    TotalSaleValue: fromPaisa(amounts.saleValue),
    TotalTaxCharged: fromPaisa(amounts.tax),
    Discount: fromPaisa(amounts.discount),
    FurtherTax: 0,
    PaymentMode: PRA_PAYMENT_MODE[invoice.paymentMethod],
    RefUSIN: refUsin,
    InvoiceType: PRA_INVOICE_TYPE[kind],
    Items: amounts.items.map(({ line: l, quantity, unit, tax, discount, total }) => ({
      ItemCode: l.itemCode,
      ItemName: l.itemName,
      Quantity: quantity,
      PCTCode: praPctCode(l.serviceItem.pctOrHsCode),
      TaxRate: l.taxRate,
      SaleValue: fromPaisa(unit),
      TotalAmount: fromPaisa(total),
      TaxCharged: fromPaisa(tax),
      Discount: fromPaisa(discount),
      FurtherTax: 0,
      InvoiceType: PRA_INVOICE_TYPE[kind],
      RefUSIN: refUsin,
    })),
  };
}

const validPosId = (posId: string | null): posId is string => Boolean(posId) && Number.isFinite(Number(posId));

/** Server-side PRA submission. Returns null when the browser handles it (local SFD). */
async function syncPra(
  invoice: InvoiceWithLines,
  lines: FiscalLine[],
  settings: TaxSettings,
  buyer: Buyer,
  kind: FiscalDocumentKind,
): Promise<SyncOutcome | null> {
  const what = kind === "CREDIT" ? "credit note" : "invoice";
  if (lines.length === 0) {
    return { status: "NOT_APPLICABLE", fiscalNumber: null, qrPayload: null, log: "No service lines on this invoice." };
  }
  if (!validPosId(settings.praPosId)) return pending(`PRA POS ID not configured — ${what} queued.`);

  if (settings.praSubmissionMode === "LOCAL_SFD_BRIDGE") {
    if (!settings.praLocalSfdUrl) return pending(`Local SFD URL not configured — ${what} queued.`);
    return null;
  }

  if (!settings.praApiToken) return pending(`PRA API token not configured — ${what} queued.`);
  return postJson(
    settings.praApiUrl,
    { Authorization: `Bearer ${settings.praApiToken}`, POSID: settings.praPosId },
    buildPraPayload(invoice, lines, settings.praPosId, buyer, kind),
    parsePraResponse,
  );
}

/* ------------------------------------------------------------------ FBR */

/** FBR wants the 7-digit NTN (without the check digit) or a 13-digit CNIC. */
function sellerNtn(ntn: string | null): string | null {
  const digits = (ntn ?? "").replace(/\D/g, "");
  if (digits.length === 8) return digits.slice(0, 7);
  return digits.length === 7 || digits.length === 13 ? digits : null;
}

function buildFbrPayload(invoice: InvoiceWithLines, lines: FiscalLine[], settings: TaxSettings, ntn: string, buyer: Buyer) {
  return {
    invoiceType: "Sale Invoice",
    invoiceDate: pkDateTime(invoice.createdAt).slice(0, 10),
    sellerNTNCNIC: ntn,
    sellerBusinessName: settings.branchName,
    sellerProvince: "Punjab",
    sellerAddress: settings.branchAddress,
    buyerNTNCNIC: "",
    buyerBusinessName: buyer.name,
    buyerProvince: "Punjab",
    buyerAddress: "",
    buyerRegistrationType: "Unregistered",
    invoiceRefNo: "",
    ...(settings.fbrEnvironment === "SANDBOX" && { scenarioId: FBR_SANDBOX_SCENARIO }),
    items: lines.map((l) => ({
      hsCode: l.serviceItem.pctOrHsCode,
      productDescription: l.itemName,
      rate: `${l.taxRate}%`,
      uoM: "Numbers, pieces, units",
      quantity: l.quantity,
      totalValues: l.lineTotal,
      valueSalesExcludingST: l.taxableAmount,
      fixedNotifiedValueOrRetailPrice: 0,
      salesTaxApplicable: l.taxAmount,
      salesTaxWithheldAtSource: 0,
      extraTax: 0,
      furtherTax: 0,
      sroScheduleNo: "",
      fedPayable: 0,
      discount: l.lineDiscount,
      saleType: "Goods at standard rate (default)",
      sroItemSerialNo: "",
    })),
  };
}

/** Report the retail lines of a sale to FBR Digital Invoicing. */
async function syncFbr(invoice: InvoiceWithLines, lines: FiscalLine[], settings: TaxSettings, buyer: Buyer): Promise<SyncOutcome> {
  if (lines.length === 0) {
    return { status: "NOT_APPLICABLE", fiscalNumber: null, qrPayload: null, log: "No retail lines on this invoice." };
  }
  if (!settings.fbrApiToken) return pending("FBR API token not configured — invoice queued.");
  const ntn = sellerNtn(settings.ntnNumber);
  if (!ntn) return pending("NTN (7 digits) is needed for FBR Digital Invoicing — set it in Settings. Invoice queued.");
  return postJson(
    FBR_DI_URLS[settings.fbrEnvironment],
    { Authorization: `Bearer ${settings.fbrApiToken}` },
    buildFbrPayload(invoice, lines, settings, ntn, buyer),
    parseFbrDiResponse,
  );
}

/* ------------------------------------------------------------ transport */

async function postJson(
  url: string,
  headers: Record<string, string>,
  payload: unknown,
  parse: (httpStatus: number, text: string) => ParsedFiscalResponse,
): Promise<SyncOutcome> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(FISCAL_TIMEOUT_MS),
      cache: "no-store",
    });
    const text = await res.text();
    return { ...parse(res.status, text), log: `${stamp()} HTTP ${res.status} ${text.slice(0, 2000)}` };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { status: "FAILED", fiscalNumber: null, qrPayload: null, log: `${stamp()} ${message}` };
  }
}

/* ------------------------------------------------------------- database */

function loadInvoice(invoiceId: string) {
  return prisma.invoice.findUnique({
    where: { id: invoiceId },
    include: { lineItems: { include: { serviceItem: { select: { pctOrHsCode: true } } } }, client: true },
  });
}

const buyerOf = (invoice: { client: { name: string; phone: string } | null }): Buyer => ({
  name: invoice.client?.name ?? "Walk-in Customer",
  phone: invoice.client?.phone ?? "",
});

/**
 * Report an invoice to PRA and/or FBR from the server and store the result.
 * Already-synced authorities are skipped, so this is safe to retry.
 * Never throws for a tax authority being down: the failure is stored on the invoice.
 *
 * Voided invoices are never reported as sales. If the sale had already been
 * reported to PRA, its credit note is sent instead (praCreditStatus).
 */
export async function syncInvoiceToTaxAuthorities(invoiceId: string, settings: TaxSettings): Promise<void> {
  const invoice = await loadInvoice(invoiceId);
  if (!invoice || invoice.status === "TEST") return; // test sales are never reported

  const buyer = buyerOf(invoice);
  const praLines = invoice.lineItems.filter((l) => l.taxAuthority === "PRA");
  const fbrLines = invoice.lineItems.filter((l) => l.taxAuthority === "FBR");

  if (invoice.status === "VOIDED") {
    const praCn = due(invoice.praCreditStatus) ? await syncPra(invoice, praLines, settings, buyer, "CREDIT") : null;
    const fbrOpen = due(invoice.fbrCreditStatus);
    if (!praCn && !fbrOpen) return;
    await prisma.invoice.update({
      where: { id: invoice.id },
      data: {
        ...(praCn && {
          praCreditStatus: praCn.status,
          praCreditNoteNumber: praCn.fiscalNumber,
          praResponseLog: appendLog(invoice.praResponseLog, `CREDIT NOTE ${praCn.log}`),
        }),
        ...(fbrOpen && {
          fbrCreditStatus: "NOT_APPLICABLE",
          fbrResponseLog: appendLog(
            invoice.fbrResponseLog,
            `${stamp()} FBR Digital Invoicing has no credit note document — adjust this invoice in the FBR portal.`,
          ),
        }),
      },
    });
    return;
  }

  const [pra, fbr] = await Promise.all([
    invoice.praStatus === "SYNCED" ? null : syncPra(invoice, praLines, settings, buyer, "SALE"),
    invoice.fbrStatus === "SYNCED" ? null : syncFbr(invoice, fbrLines, settings, buyer),
  ]);
  if (!pra && !fbr) return;

  await prisma.invoice.update({
    where: { id: invoice.id },
    data: {
      ...(pra && {
        praStatus: pra.status,
        praInvoiceNumber: pra.fiscalNumber,
        praQrPayload: pra.qrPayload,
        praResponseLog: pra.log,
      }),
      ...(fbr && { fbrStatus: fbr.status, fbrInvoiceNumber: fbr.fiscalNumber, fbrResponseLog: fbr.log }),
    },
  });
}

/* ------------------------------------------------- local SFD (browser) */

function localSfdUrl(settings: TaxSettings): string | null {
  if (settings.praSubmissionMode !== "LOCAL_SFD_BRIDGE" || !settings.praLocalSfdUrl) return null;
  return localSfdUrlProblem(settings.praLocalSfdUrl) ? null : settings.praLocalSfdUrl;
}

/** Which PRA document, if any, is still waiting to go through the local SFD. */
function localSfdKind(invoice: Pick<Invoice, "status" | "praStatus" | "praCreditStatus">): FiscalDocumentKind | null {
  if (invoice.status === "TEST") return null;
  if (invoice.status === "VOIDED") return due(invoice.praCreditStatus) ? "CREDIT" : null;
  return due(invoice.praStatus) ? "SALE" : null;
}

/** The PRA document the browser should post to the local SFD, or null if there is nothing to send. */
export async function buildLocalSfdJob(invoiceId: string, settings: TaxSettings): Promise<LocalSfdJob | null> {
  const url = localSfdUrl(settings);
  if (!url || !validPosId(settings.praPosId)) return null;
  const invoice = await loadInvoice(invoiceId);
  if (!invoice) return null;
  const kind = localSfdKind(invoice);
  const lines = invoice.lineItems.filter((l) => l.taxAuthority === "PRA");
  if (!kind || lines.length === 0) return null;
  const payload = buildPraPayload(invoice, lines, settings.praPosId, buyerOf(invoice), kind);
  console.info(
    `PRA local SFD ${kind} ${payload.USIN}: TotalSaleValue=${payload.TotalSaleValue} ` +
      `TotalTaxCharged=${payload.TotalTaxCharged} TotalBillAmount=${payload.TotalBillAmount} Items=${JSON.stringify(payload.Items)}`,
  );
  return { url, kind, payload };
}

export type RecordLocalSfdResult =
  | { ok: true; status: SyncStatus; fiscalNumber: string | null }
  | { ok: false; httpStatus: 404 | 409; error: string };

/** Store what the local SFD answered (or that it could not be reached). */
export async function recordLocalSfdResult(
  invoiceId: string,
  report: LocalSfdReport,
  settings: TaxSettings,
): Promise<RecordLocalSfdResult> {
  if (settings.praSubmissionMode !== "LOCAL_SFD_BRIDGE") {
    return { ok: false, httpStatus: 409, error: "PRA submission mode is not Local SFD." };
  }
  const invoice = await prisma.invoice.findUnique({
    where: { id: invoiceId },
    select: { status: true, praStatus: true, praCreditStatus: true, praResponseLog: true },
  });
  if (!invoice) return { ok: false, httpStatus: 404, error: "Invoice not found." };
  if (localSfdKind(invoice) !== report.kind) {
    return { ok: false, httpStatus: 409, error: "This invoice has no PRA document of that kind waiting." };
  }

  const answered = report.httpStatus !== null && report.responseText !== null;
  const parsed: ParsedFiscalResponse = answered
    ? parsePraResponse(report.httpStatus!, report.responseText!)
    : { status: "FAILED", fiscalNumber: null, qrPayload: null };
  const log = answered
    ? `${stamp()} Local SFD HTTP ${report.httpStatus} ${report.responseText!.slice(0, 2000)}`
    : `${stamp()} Local SFD unreachable at ${settings.praLocalSfdUrl ?? "(no URL)"}: ${(report.error ?? "no response").slice(0, 500)}`;

  await prisma.invoice.update({
    where: { id: invoiceId },
    data:
      report.kind === "CREDIT"
        ? {
            praCreditStatus: parsed.status,
            praCreditNoteNumber: parsed.fiscalNumber,
            praResponseLog: appendLog(invoice.praResponseLog, `CREDIT NOTE ${log}`),
          }
        : {
            praStatus: parsed.status,
            praInvoiceNumber: parsed.fiscalNumber,
            praQrPayload: parsed.qrPayload,
            praResponseLog: log,
          },
  });
  return { ok: true, status: parsed.status, fiscalNumber: parsed.fiscalNumber };
}
