"use server";

import { Prisma, type PaymentMethod } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getSettings, toTaxConfig } from "@/lib/settings";
import { calculateBill, type BillDiscountInput, type CartLineInput } from "@/lib/pricing-tax";
import { buildLocalSfdJob, syncInvoiceToTaxAuthorities } from "@/lib/fiscal";
import type { LocalSfdJob } from "@/lib/fiscal-response";
import { normalizePhone } from "@/lib/phone";

export interface CheckoutLine {
  lineId: string;
  serviceItemId: string;
  quantity: number;
  unitPrice: number;
  lineDiscount: number;
  staffId: string | null;
}

export interface CheckoutInput {
  lines: CheckoutLine[];
  billDiscount: BillDiscountInput | null;
  paymentMethod: PaymentMethod;
  client: { name: string; phone: string } | null;
  /** Appointment this sale came from ("Send to POS Cart"); marked completed on checkout. */
  appointmentId?: string | null;
}

export type CheckoutResult =
  /** `localSfd`: the browser must now send the service lines to the PRA SFD on this PC. */
  | { ok: true; invoiceId: string; localSfd: boolean }
  | { ok: false; error: string };

const PAYMENT_METHODS: PaymentMethod[] = ["CASH", "CARD", "JAZZCASH_EASYPAISA", "BANK_TRANSFER"];
const INVOICE_PREFIX = "DPX-P7-";

async function nextInvoiceNumber(tx: Prisma.TransactionClient): Promise<string> {
  const last = await tx.invoice.findFirst({
    where: { invoiceNumber: { startsWith: INVOICE_PREFIX } },
    orderBy: { invoiceNumber: "desc" },
    select: { invoiceNumber: true },
  });
  const lastSeq = last ? Number.parseInt(last.invoiceNumber.slice(INVOICE_PREFIX.length), 10) : 0;
  return `${INVOICE_PREFIX}${String((Number.isFinite(lastSeq) ? lastSeq : 0) + 1).padStart(5, "0")}`;
}

export async function createInvoice(input: CheckoutInput): Promise<CheckoutResult> {
  try {
    if (!input.lines.length) return { ok: false, error: "Cart is empty." };
    if (!PAYMENT_METHODS.includes(input.paymentMethod)) return { ok: false, error: "Invalid payment method." };

    // Validate the client phone before anything is saved.
    let phone: string | null = null;
    if (input.client?.phone.trim()) {
      phone = normalizePhone(input.client.phone);
      if (!phone) return { ok: false, error: "Client phone must be a mobile number like 0300-1234567." };
    }

    const settings = await getSettings();
    const ids = [...new Set(input.lines.map((l) => l.serviceItemId))];
    const items = await prisma.serviceItem.findMany({ where: { id: { in: ids }, isActive: true } });
    const byId = new Map(items.map((i) => [i.id, i]));

    const staffIds = [...new Set(input.lines.map((l) => l.staffId).filter((s): s is string => Boolean(s)))];
    const validStaff = new Set(
      (await prisma.staff.findMany({ where: { id: { in: staffIds }, isActive: true }, select: { id: true } })).map(
        (s) => s.id,
      ),
    );

    // Server is the source of truth: fixed-price items always use the catalog price.
    const pricingLines: CartLineInput[] = [];
    for (const line of input.lines) {
      const item = byId.get(line.serviceItemId);
      if (!item) return { ok: false, error: "An item in the cart is no longer available." };
      const quantity = Math.floor(line.quantity);
      if (!Number.isFinite(quantity) || quantity < 1 || quantity > 999) {
        return { ok: false, error: `Invalid quantity for ${item.name}.` };
      }
      const unitPrice = item.isPriceFlexible ? Number(line.unitPrice) : item.basePrice;
      if (!Number.isFinite(unitPrice) || unitPrice < 0) {
        return { ok: false, error: `Invalid price for ${item.name}.` };
      }
      pricingLines.push({
        lineId: line.lineId,
        itemType: item.itemType,
        quantity,
        unitPrice,
        lineDiscount: Math.max(0, Number(line.lineDiscount) || 0),
        customTaxRate: item.customTaxRate,
      });
    }

    const bill = calculateBill(pricingLines, toTaxConfig(settings), input.billDiscount);
    if (bill.grandTotal <= 0 && bill.subtotal <= 0) return { ok: false, error: "Bill total is zero." };

    // Optional client lookup / registration by phone.
    let clientId: string | null = null;
    if (phone) {
      const typedName = input.client?.name.trim() ?? "";
      // Older records may hold the number without the dash.
      const existing = await prisma.client.findFirst({
        where: { phone: { in: [phone, phone.replace("-", "")] } },
        select: { id: true },
      });
      const client = existing
        ? await prisma.client.update({
            where: { id: existing.id },
            data: { phone, ...(typedName && { name: typedName }) },
            select: { id: true },
          })
        : await prisma.client.upsert({
            where: { phone },
            update: {},
            create: { name: typedName || "Client", phone },
            select: { id: true },
          });
      clientId = client.id;
    }

    const hasServices = bill.lines.some((l) => l.taxAuthority === "PRA");
    const hasGoods = bill.lines.some((l) => l.taxAuthority === "FBR");

    let invoiceId: string | null = null;
    for (let attempt = 0; attempt < 5 && !invoiceId; attempt++) {
      try {
        const created = await prisma.$transaction(async (tx) => {
          const invoiceNumber = await nextInvoiceNumber(tx);
          return tx.invoice.create({
            data: {
              invoiceNumber,
              clientId,
              paymentMethod: input.paymentMethod,
              grossItemsAmount: bill.subtotal,
              itemDiscountsTotal: bill.itemDiscountsTotal,
              billDiscountAmount: bill.billDiscountAmount,
              netTaxableServices: bill.netTaxableServices,
              netTaxableGoods: bill.netTaxableGoods,
              praServiceTaxAmount: bill.praServiceTaxAmount,
              fbrGoodsTaxAmount: bill.fbrGoodsTaxAmount,
              totalTaxAmount: bill.totalTaxAmount,
              grandTotal: bill.grandTotal,
              praStatus: hasServices ? "PENDING" : "NOT_APPLICABLE",
              fbrStatus: hasGoods ? "PENDING" : "NOT_APPLICABLE",
              lineItems: {
                create: bill.lines.map((priced, idx) => {
                  const src = input.lines[idx];
                  const item = byId.get(src.serviceItemId)!;
                  return {
                    serviceItemId: item.id,
                    staffId: src.staffId && validStaff.has(src.staffId) ? src.staffId : null,
                    itemCode: item.code,
                    itemName: item.name,
                    itemType: item.itemType,
                    quantity: priced.quantity,
                    unitPrice: priced.unitPrice,
                    lineDiscount: priced.totalDiscount,
                    taxableAmount: priced.taxableAmount,
                    taxAuthority: priced.taxAuthority,
                    taxRate: priced.taxRate,
                    taxAmount: priced.taxAmount,
                    lineTotal: priced.lineTotal,
                  };
                }),
              },
            },
            select: { id: true },
          });
        });
        invoiceId = created.id;
      } catch (err) {
        // Two tills grabbed the same number — retry with the next one.
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") continue;
        throw err;
      }
    }
    if (!invoiceId) return { ok: false, error: "Could not allocate an invoice number. Please retry." };

    if (clientId) {
      await prisma.client.update({
        where: { id: clientId },
        data: {
          loyaltyPoints: { increment: Math.floor(bill.grandTotal / 100) },
          totalVisits: { increment: 1 },
          totalSpent: { increment: bill.grandTotal },
        },
      });
    }

    if (input.appointmentId) {
      await prisma.appointment.updateMany({
        where: { id: input.appointmentId, status: { in: ["BOOKED", "IN_PROGRESS"] } },
        data: { status: "COMPLETED" },
      });
      revalidatePath("/appointments");
    }

    // Report to PRA / FBR. Failures are recorded on the invoice and can be retried;
    // the sale is already saved, so nothing here may fail the checkout.
    try {
      await syncInvoiceToTaxAuthorities(invoiceId, settings);
    } catch (err) {
      console.error("Fiscal sync failed after checkout", err);
    }

    revalidatePath("/invoices");
    revalidatePath("/reports");
    revalidatePath("/clients");
    return { ok: true, invoiceId, localSfd: hasServices && settings.praSubmissionMode === "LOCAL_SFD_BRIDGE" };
  } catch (err) {
    console.error("createInvoice failed", err);
    return { ok: false, error: "Could not save the invoice. Check the database connection and try again." };
  }
}

export async function retryFiscalSync(invoiceId: string): Promise<{ ok: boolean }> {
  const settings = await getSettings();
  await syncInvoiceToTaxAuthorities(invoiceId, settings);
  revalidatePath(`/invoices/${invoiceId}`);
  revalidatePath("/invoices");
  return { ok: true };
}

/**
 * LOCAL_SFD_BRIDGE: the PRA document this browser should post to the Software
 * Fiscal Device on the reception PC, or null when nothing is waiting.
 */
export async function getLocalSfdJob(invoiceId: string): Promise<LocalSfdJob | null> {
  return buildLocalSfdJob(invoiceId, await getSettings());
}
