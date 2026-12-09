import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSettings } from "@/lib/settings";
import ThermalReceipt, { type ReceiptData } from "@/components/receipt/ThermalReceipt";
import ReceiptActions from "@/components/receipt/ReceiptActions";
import VoidInvoiceButton from "@/components/invoices/VoidInvoiceButton";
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
    praStatus: invoice.praStatus,
    fbrInvoiceNumber: invoice.fbrInvoiceNumber,
    fbrStatus: invoice.fbrStatus,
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
      serviceTaxRate: settings.serviceTaxRate,
      goodsTaxRate: settings.goodsTaxRate,
      taxInclusivePricing: settings.taxInclusivePricing,
    },
  };

  const isVoided = invoice.status === "VOIDED";
  const due = (s: string) => s === "PENDING" || s === "FAILED";
  // A voided invoice is never re-sent as a sale; only its credit note can be retried.
  const canRetrySync = isVoided
    ? due(invoice.praCreditStatus) || due(invoice.fbrCreditStatus)
    : due(invoice.praStatus) || due(invoice.fbrStatus);

  return (
    <div className="py-2">
      <ReceiptActions
        invoiceId={invoice.id}
        autoPrint={print === "1" && !isVoided}
        canRetrySync={canRetrySync}
        retryLabel={isVoided ? "Retry credit note sync" : "Retry PRA/FBR sync"}
      >
        {!isVoided && (
          <VoidInvoiceButton
            invoiceId={invoice.id}
            invoiceNumber={invoice.invoiceNumber}
            totalLabel={formatPKR(invoice.grandTotal)}
            wasSynced={invoice.praStatus === "SYNCED" || invoice.fbrStatus === "SYNCED"}
          />
        )}
      </ReceiptActions>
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
        </div>
      )}
      <div className="mx-auto w-fit rounded-lg border border-gray-200 shadow-sm print:border-0 print:shadow-none">
        <ThermalReceipt data={data} />
      </div>
    </div>
  );
}
