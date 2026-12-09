import "server-only";
import type { Invoice, InvoiceLineItem, PaymentMethod, SyncStatus, TaxSettings } from "@prisma/client";
import { prisma } from "./prisma";
import { fromPaisa, toPaisa } from "./pricing-tax";

/**
 * PRA e-IMS (Punjab services) and FBR POS (federal goods) real-time invoice reporting.
 *
 * Both systems accept the same "PostData" JSON shape (POSID, USIN, totals, Items[])
 * and return { InvoiceNumber, Code: "100", Response } on success.
 * Service lines are reported to PRA; retail-product lines are reported to FBR.
 *
 * A voided invoice that had already been reported is followed by a credit note:
 * the same payload with InvoiceType 3, the credit note number as USIN and the
 * original invoice number as RefUSIN.
 *
 * Verify endpoint URLs, PaymentMode and InvoiceType codes against the integration
 * documents issued with your POS IDs before going live.
 */

/** PostData InvoiceType: 1 = new sale, 3 = credit note. */
const INVOICE_TYPE = { SALE: 1, CREDIT: 3 } as const;
type DocumentKind = keyof typeof INVOICE_TYPE;

const FBR_URLS = {
  SANDBOX: "https://esp.fbr.gov.pk:8244/FBR/v1/api/Live/PostData",
  PRODUCTION: "https://gw.fbr.gov.pk/imsp/v1/api/Live/PostData",
} as const;

/** 1 = Cash, 2 = Card, 5 = Mixed/Other (digital wallets & bank transfer). */
const PAYMENT_MODE: Record<PaymentMethod, number> = {
  CASH: 1,
  CARD: 2,
  JAZZCASH_EASYPAISA: 5,
  BANK_TRANSFER: 5,
};

const REQUEST_TIMEOUT_MS = 15_000;

type FiscalLine = InvoiceLineItem & { serviceItem: { pctOrHsCode: string } };
type InvoiceWithLines = Invoice & { lineItems: FiscalLine[] };

interface PostDataItem {
  ItemCode: string;
  ItemName: string;
  Quantity: number;
  PCTCode: string;
  TaxRate: number;
  SaleValue: number;
  TotalAmount: number;
  TaxCharged: number;
  Discount: number;
  FurtherTax: number;
  InvoiceType: number;
  RefUSIN: string | null;
}

interface PostDataPayload {
  InvoiceNumber: string;
  POSID: number;
  USIN: string;
  DateTime: string;
  BuyerNTN: string;
  BuyerCNIC: string;
  BuyerName: string;
  BuyerPhoneNumber: string;
  TotalBillAmount: number;
  TotalQuantity: number;
  TotalSaleValue: number;
  TotalTaxCharged: number;
  Discount: number;
  FurtherTax: number;
  PaymentMode: number;
  RefUSIN: string | null;
  InvoiceType: number;
  Items: PostDataItem[];
}

interface SyncOutcome {
  status: SyncStatus;
  fiscalNumber: string | null;
  log: string;
}

function sum(values: number[]): number {
  return fromPaisa(values.reduce((a, v) => a + toPaisa(v), 0));
}

/** "YYYY-MM-DD HH:mm:ss" in Pakistan time. */
function pkDateTime(d: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}:${get("second")}`;
}

function buildPayload(
  invoice: InvoiceWithLines,
  lines: FiscalLine[],
  posId: string,
  buyer: { name: string; phone: string },
  kind: DocumentKind,
): PostDataPayload {
  const isCredit = kind === "CREDIT";
  const refUsin = isCredit ? invoice.invoiceNumber : null;
  const items: PostDataItem[] = lines.map((l) => ({
    ItemCode: l.itemCode,
    ItemName: l.itemName,
    Quantity: l.quantity,
    PCTCode: l.serviceItem.pctOrHsCode,
    TaxRate: l.taxRate,
    SaleValue: l.taxableAmount,
    TotalAmount: l.lineTotal,
    TaxCharged: l.taxAmount,
    Discount: l.lineDiscount,
    FurtherTax: 0,
    InvoiceType: INVOICE_TYPE[kind],
    RefUSIN: refUsin,
  }));

  return {
    InvoiceNumber: "",
    POSID: Number(posId),
    USIN: isCredit ? (invoice.creditNoteNumber ?? `CN-${invoice.invoiceNumber}`) : invoice.invoiceNumber,
    DateTime: pkDateTime(isCredit ? (invoice.voidedAt ?? new Date()) : invoice.createdAt),
    BuyerNTN: "",
    BuyerCNIC: "",
    BuyerName: buyer.name,
    BuyerPhoneNumber: buyer.phone,
    TotalBillAmount: sum(lines.map((l) => l.lineTotal)),
    TotalQuantity: lines.reduce((a, l) => a + l.quantity, 0),
    TotalSaleValue: sum(lines.map((l) => l.taxableAmount)),
    TotalTaxCharged: sum(lines.map((l) => l.taxAmount)),
    Discount: sum(lines.map((l) => l.lineDiscount)),
    FurtherTax: 0,
    PaymentMode: PAYMENT_MODE[invoice.paymentMethod],
    RefUSIN: refUsin,
    InvoiceType: INVOICE_TYPE[kind],
    Items: items,
  };
}

async function postInvoice(url: string, token: string, payload: PostDataPayload): Promise<SyncOutcome> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      cache: "no-store",
    });
    const text = await res.text();
    let body: { InvoiceNumber?: string; Code?: string | number; Response?: string } = {};
    try {
      body = JSON.parse(text) as typeof body;
    } catch {
      /* non-JSON response — logged below */
    }
    const ok = res.ok && String(body.Code) === "100" && Boolean(body.InvoiceNumber);
    return {
      status: ok ? "SYNCED" : "FAILED",
      fiscalNumber: ok ? (body.InvoiceNumber ?? null) : null,
      log: `[${new Date().toISOString()}] HTTP ${res.status} ${text.slice(0, 2000)}`,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { status: "FAILED", fiscalNumber: null, log: `[${new Date().toISOString()}] ${message}` };
  }
}

async function syncAuthority(
  invoice: InvoiceWithLines,
  lines: FiscalLine[],
  creds: { posId: string | null; token: string | null; url: string },
  buyer: { name: string; phone: string },
  kind: DocumentKind = "SALE",
): Promise<SyncOutcome> {
  if (lines.length === 0) {
    return { status: "NOT_APPLICABLE", fiscalNumber: null, log: "No lines for this authority." };
  }
  if (!creds.posId || !creds.token || !Number.isFinite(Number(creds.posId))) {
    return {
      status: "PENDING",
      fiscalNumber: null,
      log: `[${new Date().toISOString()}] POS ID / API token not configured — ${kind === "CREDIT" ? "credit note" : "invoice"} queued.`,
    };
  }
  return postInvoice(creds.url, creds.token, buildPayload(invoice, lines, creds.posId, buyer, kind));
}

/**
 * Report an invoice to PRA and/or FBR and store the result.
 * Already-synced authorities are skipped, so this is safe to retry.
 *
 * Voided invoices are never reported as sales. If the sale had already been
 * reported, its credit note is sent instead (praCreditStatus / fbrCreditStatus).
 */
export async function syncInvoiceToTaxAuthorities(invoiceId: string, settings: TaxSettings): Promise<void> {
  const invoice = await prisma.invoice.findUnique({
    where: { id: invoiceId },
    include: { lineItems: { include: { serviceItem: { select: { pctOrHsCode: true } } } }, client: true },
  });
  if (!invoice) return;

  const buyer = { name: invoice.client?.name ?? "Walk-in Customer", phone: invoice.client?.phone ?? "" };
  const praLines = invoice.lineItems.filter((l) => l.taxAuthority === "PRA");
  const fbrLines = invoice.lineItems.filter((l) => l.taxAuthority === "FBR");
  const praCreds = { posId: settings.praPosId, token: settings.praApiToken, url: settings.praApiUrl };
  const fbrCreds = { posId: settings.fbrPosId, token: settings.fbrApiToken, url: FBR_URLS[settings.fbrEnvironment] };

  if (invoice.status === "VOIDED") {
    const due = (s: SyncStatus) => s === "PENDING" || s === "FAILED";
    const [praCn, fbrCn] = await Promise.all([
      due(invoice.praCreditStatus) ? syncAuthority(invoice, praLines, praCreds, buyer, "CREDIT") : null,
      due(invoice.fbrCreditStatus) ? syncAuthority(invoice, fbrLines, fbrCreds, buyer, "CREDIT") : null,
    ]);
    const append = (prev: string | null, o: SyncOutcome) => `${prev ? `${prev}
` : ""}CREDIT NOTE ${o.log}`.slice(-6000);
    if (praCn || fbrCn) {
      await prisma.invoice.update({
        where: { id: invoice.id },
        data: {
          ...(praCn && {
            praCreditStatus: praCn.status,
            praCreditNoteNumber: praCn.fiscalNumber,
            praResponseLog: append(invoice.praResponseLog, praCn),
          }),
          ...(fbrCn && {
            fbrCreditStatus: fbrCn.status,
            fbrCreditNoteNumber: fbrCn.fiscalNumber,
            fbrResponseLog: append(invoice.fbrResponseLog, fbrCn),
          }),
        },
      });
    }
    return;
  }

  const [pra, fbr] = await Promise.all([
    invoice.praStatus === "SYNCED"
      ? null
      : syncAuthority(invoice, praLines, praCreds, buyer),
    invoice.fbrStatus === "SYNCED"
      ? null
      : syncAuthority(invoice, fbrLines, fbrCreds, buyer),
  ]);

  await prisma.invoice.update({
    where: { id: invoice.id },
    data: {
      ...(pra && { praStatus: pra.status, praInvoiceNumber: pra.fiscalNumber, praResponseLog: pra.log }),
      ...(fbr && { fbrStatus: fbr.status, fbrInvoiceNumber: fbr.fiscalNumber, fbrResponseLog: fbr.log }),
    },
  });
}
