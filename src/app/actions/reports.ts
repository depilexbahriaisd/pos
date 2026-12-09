"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { businessDateValue, isDateString, pkDateString } from "@/lib/dates";
import { roundPKR } from "@/lib/pricing-tax";
import { getDrawerTotals } from "@/lib/reports";

export interface CashClosingInput {
  /** Pakistan business day "YYYY-MM-DD". */
  businessDate: string;
  openingCash: number;
  actualCashCounted: number;
  notes: string;
}

export type CashClosingResult = { ok: true } | { ok: false; error: string };

/**
 * Save the day's Z-Report. Sales figures are taken from the invoices on the
 * server, never from the browser. A closing cannot be changed once saved.
 */
export async function saveCashClosing(input: CashClosingInput): Promise<CashClosingResult> {
  if (!isDateString(input.businessDate)) return { ok: false, error: "Invalid business date." };
  if (input.businessDate > pkDateString()) return { ok: false, error: "A future day cannot be closed." };
  for (const [label, v] of [
    ["Opening float", input.openingCash],
    ["Actual cash counted", input.actualCashCounted],
  ] as const) {
    if (!Number.isFinite(v) || v < 0 || v > 100_000_000) return { ok: false, error: `${label} must be 0 or more.` };
  }

  try {
    const totals = await getDrawerTotals(input.businessDate);
    const openingCash = roundPKR(input.openingCash);
    const actualCashCounted = roundPKR(input.actualCashCounted);
    await prisma.cashClosing.create({
      data: {
        businessDate: businessDateValue(input.businessDate),
        openingCash,
        cashSales: totals.cashSales,
        cardAndDigitalSales: totals.cardAndDigitalSales,
        actualCashCounted,
        variance: roundPKR(actualCashCounted - (openingCash + totals.cashSales)),
        notes: input.notes.trim().slice(0, 1000) || null,
      },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return { ok: false, error: "This day has already been closed. A closing record is locked." };
    }
    console.error("saveCashClosing failed", err);
    return { ok: false, error: "Could not save the closing record." };
  }
  revalidatePath("/reports");
  return { ok: true };
}
