import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSettings } from "@/lib/settings";
import ThermalReceipt, { type ReceiptData } from "@/components/receipt/ThermalReceipt";
import ReceiptActions from "@/components/receipt/ReceiptActions";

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

  const canRetrySync = ["PENDING", "FAILED"].includes(invoice.praStatus) || ["PENDING", "FAILED"].includes(invoice.fbrStatus);

  return (
    <div className="py-2">
      <ReceiptActions invoiceId={invoice.id} autoPrint={print === "1"} canRetrySync={canRetrySync} />
      <div className="mx-auto w-fit rounded-lg border border-gray-200 shadow-sm print:border-0 print:shadow-none">
        <ThermalReceipt data={data} />
      </div>
    </div>
  );
}
