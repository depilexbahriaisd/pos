"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getSettings } from "@/lib/settings";
import { syncInvoiceToTaxAuthorities } from "@/lib/fiscal";

export type VoidResult = { ok: true; creditNoteNumber: string } | { ok: false; error: string };

/** Credit note reference: derived from the invoice it cancels, so it is unique and traceable. */
const creditNoteNumberFor = (invoiceNumber: string) => `CN-${invoiceNumber}`;

/**
 * Void a completed invoice and issue a credit note.
 * The invoice stays on record (status VOIDED) but leaves all revenue totals.
 * If the bill had already been reported to PRA, a credit note is sent
 * (by this server, or by the browser through the local SFD).
 */
export async function voidInvoice(invoiceId: string, reason: string): Promise<VoidResult> {
  const voidReason = reason.trim();
  if (voidReason.length < 3) return { ok: false, error: "Enter a reason for voiding this invoice." };
  if (voidReason.length > 500) return { ok: false, error: "Reason is too long (500 characters max)." };

  try {
    const creditNoteNumber = await prisma.$transaction(async (tx) => {
      const invoice = await tx.invoice.findUnique({
        where: { id: invoiceId },
        select: { invoiceNumber: true, status: true, praStatus: true, fbrStatus: true, clientId: true, grandTotal: true },
      });
      if (!invoice) throw new VoidError("Invoice not found.");
      if (invoice.status !== "COMPLETED") throw new VoidError("This invoice has already been voided.");

      const number = creditNoteNumberFor(invoice.invoiceNumber);
      // The status guard makes a double-click or a second till a no-op.
      const updated = await tx.invoice.updateMany({
        where: { id: invoiceId, status: "COMPLETED" },
        data: {
          status: "VOIDED",
          voidReason,
          voidedAt: new Date(),
          creditNoteNumber: number,
          praCreditStatus: invoice.praStatus === "SYNCED" ? "PENDING" : "NOT_APPLICABLE",
          // FBR Digital Invoicing has no credit note document (see lib/fiscal.ts).
          fbrCreditStatus: "NOT_APPLICABLE",
        },
      });
      if (updated.count !== 1) throw new VoidError("This invoice has already been voided.");

      if (invoice.clientId) {
        await tx.client.update({
          where: { id: invoice.clientId },
          data: {
            totalVisits: { decrement: 1 },
            totalSpent: { decrement: invoice.grandTotal },
            loyaltyPoints: { decrement: Math.floor(invoice.grandTotal / 100) },
          },
        });
      }
      return number;
    });

    // Send the credit note to PRA where the sale had been reported.
    // A failure is recorded on the invoice and can be retried from the receipt page.
    try {
      await syncInvoiceToTaxAuthorities(invoiceId, await getSettings());
    } catch (err) {
      console.error("Credit note sync failed", err);
    }

    revalidatePath("/invoices");
    revalidatePath(`/invoices/${invoiceId}`);
    revalidatePath("/reports");
    revalidatePath("/clients");
    return { ok: true, creditNoteNumber };
  } catch (err) {
    if (err instanceof VoidError) return { ok: false, error: err.message };
    console.error("voidInvoice failed", err);
    return { ok: false, error: "Could not void the invoice. Check the connection and try again." };
  }
}

class VoidError extends Error {}

export type MarkTestResult = { ok: true } | { ok: false; error: string };

/**
 * Mark a completed invoice as a test / demo sale.
 * Allowed only while neither PRA nor FBR has accepted it: a reported sale is a
 * real tax record and must be voided with a credit note instead. The invoice
 * keeps its number but leaves all revenue, tax and client totals, and is never
 * sent to PRA or FBR.
 */
export async function markInvoiceAsTest(invoiceId: string): Promise<MarkTestResult> {
  try {
    await prisma.$transaction(async (tx) => {
      const invoice = await tx.invoice.findUnique({
        where: { id: invoiceId },
        select: {
          status: true,
          praStatus: true,
          fbrStatus: true,
          praResponseLog: true,
          fbrResponseLog: true,
          clientId: true,
          grandTotal: true,
        },
      });
      if (!invoice) throw new VoidError("Invoice not found.");
      if (invoice.status === "TEST") throw new VoidError("This invoice is already marked as a test.");
      if (invoice.status !== "COMPLETED") throw new VoidError("A voided invoice cannot be marked as a test.");
      if (invoice.praStatus === "SYNCED" || invoice.fbrStatus === "SYNCED") {
        throw new VoidError("This sale was already reported to PRA / FBR. Void it with a credit note instead.");
      }

      const note = `[${new Date().toISOString()}] Marked as a test invoice — not reported.`;
      const withNote = (log: string | null) => `${log ? `${log}\n` : ""}${note}`.slice(-6000);
      const updated = await tx.invoice.updateMany({
        // The guards stop a race with a sync that finishes at the same moment.
        where: { id: invoiceId, status: "COMPLETED", praStatus: { not: "SYNCED" }, fbrStatus: { not: "SYNCED" } },
        data: {
          status: "TEST",
          praStatus: "NOT_APPLICABLE",
          fbrStatus: "NOT_APPLICABLE",
          praResponseLog: withNote(invoice.praResponseLog),
          fbrResponseLog: withNote(invoice.fbrResponseLog),
        },
      });
      if (updated.count !== 1) throw new VoidError("This invoice changed meanwhile. Reload the page and try again.");

      if (invoice.clientId) {
        await tx.client.update({
          where: { id: invoice.clientId },
          data: {
            totalVisits: { decrement: 1 },
            totalSpent: { decrement: invoice.grandTotal },
            loyaltyPoints: { decrement: Math.floor(invoice.grandTotal / 100) },
          },
        });
      }
    });

    revalidatePath("/invoices");
    revalidatePath(`/invoices/${invoiceId}`);
    revalidatePath("/reports");
    revalidatePath("/clients");
    return { ok: true };
  } catch (err) {
    if (err instanceof VoidError) return { ok: false, error: err.message };
    console.error("markInvoiceAsTest failed", err);
    return { ok: false, error: "Could not update the invoice. Check the connection and try again." };
  }
}
