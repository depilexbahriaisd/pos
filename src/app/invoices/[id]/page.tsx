import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSettings } from "@/lib/settings";
import ThermalReceipt, { type ReceiptData } from "@/components/receipt/ThermalReceipt";
import ReceiptActions from "@/components/receipt/ReceiptActions";
import VoidInvoiceButton from "@/components/invoices/VoidInvoiceButton";
import MarkTestInvoiceButton from "@/components/invoices/MarkTestInvoiceButton";
import { formatPKR } from "@/lib/pricing-tax";
import { formatPkDateTime } from "@/lib/dates";

export const dynamic = "force-dynamic";

export default async function InvoicePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ print?: string }>;
}) {
  const [{ id }, { print }] = await Promise.all([params, searchParams]);
  const [invoice, settings] = await Promise.all([
    prisma.invoice.findUnique({
      where: { id },
      include: {
        client: { select: { name: true, phone: true } },
        lineItems: { include: { staff: { select: { name: true } } }, orderBy: { id: "asc" } },
      },
    }),
    getSettings(),
  ]);
  if (!invoice) notFound();

  const data: ReceiptData = {
    invoiceNumber: invoice.invoiceNumber,
    createdAt: invoice.createdAt.toISOString(),
    paymentMethod: invoice.paymentMethod,
    clientName: invoice.client?.name ?? null,
    clientPhone: invoice.client?.phone ?? null,
    grossItemsAmount: invoice.grossItemsAmount,
    itemDiscountsTotal: invoice.itemDiscountsTotal,
    billDiscountAmount: invoice.billDiscountAmount,
    netTaxableServices: invoice.netTaxableServices,
    netTaxableGoods: invoice.netTaxableGoods,
    praServiceTaxAmount: invoice.praServiceTaxAmount,
    fbrGoodsTaxAmount: invoice.fbrGoodsTaxAmount,
    totalTaxAmount: invoice.totalTaxAmount,
    grandTotal: invoice.grandTotal,
    praInvoiceNumber: invoice.praInvoiceNumber,
    praQrPayload: invoice.praQrPayload,
    praStatus: invoice.praStatus,
    fbrInvoiceNumber: invoice.fbrInvoiceNumber,
    fbrStatus: invoice.fbrStatus,
    isTest: invoice.status === "TEST",
    voided:
      invoice.status === "VOIDED"
        ? {
            creditNoteNumber: invoice.creditNoteNumber,
            voidedAt: invoice.voidedAt?.toISOString() ?? null,
            reason: invoice.voidReason,
          }
        : null,
    lines: invoice.lineItems.map((l) => ({
      id: l.id,
      itemCode: l.itemCode,
      itemName: l.itemName,
      itemType: l.itemType,
      quantity: l.quantity,
      unitPrice: l.unitPrice,
      lineDiscount: l.lineDiscount,
      taxableAmount: l.taxableAmount,
      taxAuthority: l.taxAuthority,
      taxRate: l.taxRate,
      taxAmount: l.taxAmount,
      lineTotal: l.lineTotal,
      staffName: l.staff?.name ?? null,
    })),
    branch: {
      name: settings.branchName,
      address: settings.branchAddress,
      pnTnNumber: settings.pnTnNumber,
      ntnNumber: settings.ntnNumber,
      strnNumber: settings.strnNumber,
      praPosId: settings.praPosId,
      serviceTaxRate: settings.serviceTaxRate,
      goodsTaxRate: settings.goodsTaxRate,
      taxInclusivePricing: settings.taxInclusivePricing,
    },
  };

  const isVoided = invoice.status === "VOIDED";
  const isTest = invoice.status === "TEST";
  const due = (s: string) => s === "PENDING" || s === "FAILED";
  // A voided invoice is never re-sent as a sale; only its credit note can be retried.
  // A test invoice is never sent at all.
  const canRetrySync = isTest
    ? false
    : isVoided
      ? due(invoice.praCreditStatus) || due(invoice.fbrCreditStatus)
      : due(invoice.praStatus) || due(invoice.fbrStatus);

  // Latest log entry for anything still waiting, so staff can see why.
  const lastLine = (log: string | null) => log?.trim().split("\n").pop()?.slice(0, 400) ?? "";
  const syncIssues = [
    { label: isVoided ? "PRA credit note" : "PRA", status: isVoided ? invoice.praCreditStatus : invoice.praStatus, detail: lastLine(invoice.praResponseLog) },
    { label: "FBR", status: isVoided ? invoice.fbrCreditStatus : invoice.fbrStatus, detail: lastLine(invoice.fbrResponseLog) },
  ].filter((i) => due(i.status));

  return (
    <div className="py-2">
      <ReceiptActions
        invoiceId={invoice.id}
        autoPrint={print === "1" && !isVoided && !isTest}
        canRetrySync={canRetrySync}
        retryLabel={isVoided ? "Retry credit note sync" : "Retry PRA/FBR sync"}
      >
        {invoice.status === "COMPLETED" && (
          <VoidInvoiceButton
            invoiceId={invoice.id}
            invoiceNumber={invoice.invoiceNumber}
            totalLabel={formatPKR(invoice.grandTotal)}
            wasSynced={invoice.praStatus === "SYNCED"}
            fbrSynced={invoice.fbrStatus === "SYNCED"}
          />
        )}
        {invoice.status === "COMPLETED" && invoice.praStatus !== "SYNCED" && invoice.fbrStatus !== "SYNCED" && (
          <MarkTestInvoiceButton
            invoiceId={invoice.id}
            invoiceNumber={invoice.invoiceNumber}
            totalLabel={formatPKR(invoice.grandTotal)}
          />
        )}
      </ReceiptActions>
      {isTest && (
        <div className="no-print mx-auto mb-4 w-full max-w-md rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p className="font-semibold">Test invoice</p>
          <p className="mt-1">
            This was a demo or practice sale. It is not sent to PRA or FBR and is left out of all sales, tax, cash and
            client totals.
          </p>
        </div>
      )}
      {isVoided && (
        <div className="no-print mx-auto mb-4 w-full max-w-md rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          <p className="font-semibold">
            Voided — credit note {invoice.creditNoteNumber}
            {invoice.voidedAt ? ` · ${formatPkDateTime(invoice.voidedAt)}` : ""}
          </p>
          <p className="mt-1">Reason: {invoice.voidReason}</p>
          <p className="mt-1 text-xs">
            {invoice.praCreditStatus === "NOT_APPLICABLE" && invoice.fbrCreditStatus === "NOT_APPLICABLE"
              ? "The original bill had not been reported to PRA / FBR, so no credit note was transmitted."
              : [
                  invoice.praCreditStatus !== "NOT_APPLICABLE" &&
                    `PRA credit note: ${invoice.praCreditStatus}${invoice.praCreditNoteNumber ? ` (${invoice.praCreditNoteNumber})` : ""}`,
                  invoice.fbrCreditStatus !== "NOT_APPLICABLE" &&
                    `FBR credit note: ${invoice.fbrCreditStatus}${invoice.fbrCreditNoteNumber ? ` (${invoice.fbrCreditNoteNumber})` : ""}`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
          </p>
          {invoice.fbrStatus === "SYNCED" && (
            <p className="mt-1 text-xs">
              Retail items on this bill were reported to FBR ({invoice.fbrInvoiceNumber}). FBR Digital Invoicing has no credit
              note, so adjust that invoice in the FBR portal.
            </p>
          )}
        </div>
      )}
      {syncIssues.length > 0 && (
        <div className="no-print mx-auto mb-4 w-full max-w-md rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <p className="text-sm font-semibold">Not yet reported to the tax authority</p>
          {syncIssues.map((issue) => (
            <p key={issue.label} className="mt-1 break-words">
              <span className="font-semibold">
                {issue.label}: {issue.status}
              </span>
              {issue.detail ? ` — ${issue.detail}` : ""}
            </p>
          ))}
          <p className="mt-1">The sale is saved and the receipt can be printed. Use the retry button once the problem is fixed.</p>
        </div>
      )}
      <div className="mx-auto w-fit rounded-lg border border-gray-200 shadow-sm print:border-0 print:shadow-none">
        <ThermalReceipt data={data} />
      </div>
    </div>
  );
}
