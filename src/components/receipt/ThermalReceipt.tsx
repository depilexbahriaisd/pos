"use client";

import { QRCodeSVG } from "qrcode.react";
import { formatPKR } from "@/lib/pricing-tax";
import { PAYMENT_LABELS } from "@/lib/types";

export interface ReceiptLine {
  id: string;
  itemCode: string;
  itemName: string;
  itemType: "SERVICE" | "RETAIL_PRODUCT";
  quantity: number;
  unitPrice: number;
  lineDiscount: number;
  taxableAmount: number;
  taxAuthority: "PRA" | "FBR";
  taxRate: number;
  taxAmount: number;
  lineTotal: number;
  staffName: string | null;
}

export interface ReceiptData {
  invoiceNumber: string;
  createdAt: string; // ISO
  paymentMethod: keyof typeof PAYMENT_LABELS;
  clientName: string | null;
  clientPhone: string | null;
  grossItemsAmount: number;
  itemDiscountsTotal: number;
  billDiscountAmount: number;
  netTaxableServices: number;
  netTaxableGoods: number;
  praServiceTaxAmount: number;
  fbrGoodsTaxAmount: number;
  totalTaxAmount: number;
  grandTotal: number;
  praInvoiceNumber: string | null;
  praStatus: string;
  fbrInvoiceNumber: string | null;
  fbrStatus: string;
  /** Set when the invoice has been voided. */
  voided?: { creditNoteNumber: string | null; voidedAt: string | null; reason: string | null } | null;
  lines: ReceiptLine[];
  branch: {
    name: string;
    address: string;
    pnTnNumber: string | null;
    ntnNumber: string | null;
    strnNumber: string | null;
    serviceTaxRate: number;
    goodsTaxRate: number;
    taxInclusivePricing: boolean;
  };
}

const money = (n: number) => formatPKR(n).replace("Rs. ", "");

function Dash() {
  return <div className="my-1.5 border-t border-dashed border-black" />;
}

function Line({ left, right, bold = false }: { left: React.ReactNode; right: React.ReactNode; bold?: boolean }) {
  return (
    <div className={`flex justify-between gap-2 ${bold ? "font-bold" : ""}`}>
      <span>{left}</span>
      <span className="whitespace-nowrap text-right">{right}</span>
    </div>
  );
}

export default function ThermalReceipt({ data }: { data: ReceiptData }) {
  const date = new Date(data.createdAt);
  const dateStr = date.toLocaleString("en-GB", {
    timeZone: "Asia/Karachi",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });

  const praRates = [...new Set(data.lines.filter((l) => l.taxAuthority === "PRA").map((l) => l.taxRate))];
  const fbrRates = [...new Set(data.lines.filter((l) => l.taxAuthority === "FBR").map((l) => l.taxRate))];
  const label = (rates: number[], fallback: number) => (rates.length > 1 ? "mixed" : `${rates[0] ?? fallback}%`);

  const hasPra = data.lines.some((l) => l.taxAuthority === "PRA");
  const hasFbr = data.lines.some((l) => l.taxAuthority === "FBR");

  return (
    <div
      className="print-area mx-auto w-[80mm] bg-white px-[3mm] py-[4mm] font-mono text-[11px] leading-snug text-black"
      style={{ WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" }}
    >
      {/* Header */}
      <div className="text-center">
        {/* eslint-disable-next-line @next/next/no-img-element -- plain img prints reliably on thermal printers */}
        <img src="/logo.png" alt="Depilex" className="mx-auto h-16 w-16 object-contain" />
        <p className="text-[13px] font-bold leading-tight">{data.branch.name}</p>
        <p>{data.branch.address}</p>
        {data.branch.pnTnNumber && <p>PNTN: {data.branch.pnTnNumber}</p>}
        {data.branch.ntnNumber && <p>NTN: {data.branch.ntnNumber}</p>}
        {data.branch.strnNumber && <p>STRN: {data.branch.strnNumber}</p>}
        <p className="mt-1 font-bold">{data.voided ? "CREDIT NOTE" : "SALES TAX INVOICE"}</p>
      </div>
      {data.voided && (
        <div className="my-1.5 border-2 border-black px-1 py-1 text-center">
          <p className="text-[13px] font-bold">*** VOIDED ***</p>
          <p>Credit Note #: {data.voided.creditNoteNumber}</p>
          {data.voided.voidedAt && (
            <p>
              {new Date(data.voided.voidedAt).toLocaleString("en-GB", {
                timeZone: "Asia/Karachi",
                day: "2-digit",
                month: "short",
                year: "numeric",
                hour: "2-digit",
                minute: "2-digit",
                hour12: true,
              })}
            </p>
          )}
          {data.voided.reason && <p>Reason: {data.voided.reason}</p>}
          <p>Original invoice cancelled in full</p>
        </div>
      )}
      <Dash />
      <Line left="Invoice #" right={data.invoiceNumber} />
      <Line left="Date" right={dateStr} />
      <Line left="Payment" right={PAYMENT_LABELS[data.paymentMethod]} />
      {data.clientName && <Line left="Client" right={data.clientName} />}
      {data.clientPhone && <Line left="Phone" right={data.clientPhone} />}
      <Dash />

      {/* Items */}
      <div className="flex justify-between font-bold">
        <span>Item</span>
        <span>Amount</span>
      </div>
      <Dash />
      {data.lines.map((l) => (
        <div key={l.id} className="mb-1.5">
          <p className="font-bold">
            {l.itemName} <span className="font-normal">[{l.itemCode}]</span>
          </p>
          <Line left={`${l.quantity} x ${money(l.unitPrice)}`} right={money(l.quantity * l.unitPrice)} />
          {l.lineDiscount > 0 && <Line left="  Discount" right={`-${money(l.lineDiscount)}`} />}
          <Line left={`  ${l.taxAuthority} tax @ ${l.taxRate}%`} right={money(l.taxAmount)} />
          {l.staffName && <p className="text-[10px]">  Stylist: {l.staffName}</p>}
        </div>
      ))}
      <Dash />

      {/* Totals */}
      <Line left="Gross Amount" right={money(data.grossItemsAmount)} />
      {data.itemDiscountsTotal > 0 && <Line left="Item Discounts" right={`-${money(data.itemDiscountsTotal)}`} />}
      {data.billDiscountAmount > 0 && <Line left="Bill Discount" right={`-${money(data.billDiscountAmount)}`} />}
      {hasPra && <Line left="Taxable Services" right={money(data.netTaxableServices)} />}
      {hasFbr && <Line left="Taxable Goods" right={money(data.netTaxableGoods)} />}
      <Line
        left={`PRA Service Tax (${label(praRates, data.branch.serviceTaxRate)})`}
        right={money(data.praServiceTaxAmount)}
      />
      <Line left={`FBR GST (${label(fbrRates, data.branch.goodsTaxRate)})`} right={money(data.fbrGoodsTaxAmount)} />
      <Line left="Total Tax" right={money(data.totalTaxAmount)} />
      <Dash />
      <div className="flex justify-between text-[14px] font-bold">
        <span>TOTAL (PKR)</span>
        <span>{money(data.grandTotal)}</span>
      </div>
      {data.branch.taxInclusivePricing && <p className="text-center text-[10px]">Prices inclusive of applicable taxes</p>}
      <Dash />

      {/* Fiscal QR codes */}
      <div className="flex justify-around gap-2 text-center text-[10px]">
        {hasPra && (
          <div className="flex flex-col items-center">
            <p className="font-bold">PRA e-IMS</p>
            <QRCodeSVG value={data.praInvoiceNumber ?? data.invoiceNumber} size={92} level="M" marginSize={1} />
            <p className="mt-0.5 break-all">{data.praInvoiceNumber ?? `Pending (${data.praStatus})`}</p>
          </div>
        )}
        {hasFbr && (
          <div className="flex flex-col items-center">
            <p className="font-bold">FBR POS</p>
            <QRCodeSVG value={data.fbrInvoiceNumber ?? data.invoiceNumber} size={92} level="M" marginSize={1} />
            <p className="mt-0.5 break-all">{data.fbrInvoiceNumber ?? `Pending (${data.fbrStatus})`}</p>
          </div>
        )}
      </div>
      {hasPra && <p className="mt-1 text-center text-[10px]">Verify via PRA &quot;Tax Asaan&quot; app</p>}
      {hasFbr && <p className="text-center text-[10px]">Verify via FBR &quot;Tax Asaan&quot; app</p>}
      <Dash />
      <p className="text-center">Thank you for visiting Depilex!</p>
      <p className="text-center text-[10px]">Bahria Town Phase 7, Rawalpindi</p>
    </div>
  );
}
