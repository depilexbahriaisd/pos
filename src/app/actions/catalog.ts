"use server";

import { Prisma, type ItemType } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";

export interface ServiceItemInput {
  id?: string;
  code: string;
  name: string;
  description: string;
  category: string;
  itemType: ItemType;
  basePrice: number;
  priceDisplay: string;
  isPriceFlexible: boolean;
  durationMins: number;
  pctOrHsCode: string;
  /** null → use the default rate for the item type */
  customTaxRate: number | null;
  isActive: boolean;
}

export type ActionResult = { ok: true } | { ok: false; error: string };

function validate(input: ServiceItemInput): string | null {
  if (!input.code.trim()) return "Code is required.";
  if (!input.name.trim()) return "Name is required.";
  if (!input.category.trim()) return "Category is required.";
  if (input.itemType !== "SERVICE" && input.itemType !== "RETAIL_PRODUCT") return "Invalid item type.";
  if (!Number.isFinite(input.basePrice) || input.basePrice < 0) return "Base price must be 0 or more.";
  if (!Number.isInteger(input.durationMins) || input.durationMins < 0) return "Duration must be a whole number.";
  if (input.customTaxRate !== null && (!Number.isFinite(input.customTaxRate) || input.customTaxRate < 0 || input.customTaxRate > 100)) {
    return "Custom tax rate must be between 0 and 100.";
  }
  return null;
}

export async function saveServiceItem(input: ServiceItemInput): Promise<ActionResult> {
  const error = validate(input);
  if (error) return { ok: false, error };

  const data = {
    code: input.code.trim().toUpperCase(),
    name: input.name.trim(),
    description: input.description.trim() || null,
    category: input.category.trim(),
    itemType: input.itemType,
    basePrice: input.basePrice,
    priceDisplay:
      input.priceDisplay.trim() || `Rs. ${input.basePrice.toLocaleString("en-PK", { maximumFractionDigits: 2 })}`,
    isPriceFlexible: input.isPriceFlexible,
    durationMins: input.durationMins,
    pctOrHsCode: input.pctOrHsCode.trim() || (input.itemType === "SERVICE" ? "9810.0000" : ""),
    customTaxRate: input.customTaxRate,
    isActive: input.isActive,
  };

  try {
    if (input.id) {
      await prisma.serviceItem.update({ where: { id: input.id }, data });
    } else {
      await prisma.serviceItem.create({ data });
    }
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return { ok: false, error: `Code ${data.code} is already used by another item.` };
    }
    console.error("saveServiceItem failed", err);
    return { ok: false, error: "Could not save the item." };
  }

  revalidatePath("/services");
  revalidatePath("/pos");
  return { ok: true };
}

export async function setServiceItemActive(id: string, isActive: boolean): Promise<ActionResult> {
  try {
    await prisma.serviceItem.update({ where: { id }, data: { isActive } });
  } catch (err) {
    console.error("setServiceItemActive failed", err);
    return { ok: false, error: "Could not update the item." };
  }
  revalidatePath("/services");
  revalidatePath("/pos");
  return { ok: true };
}
