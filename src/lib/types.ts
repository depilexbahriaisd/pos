import type { ItemType } from "./pricing-tax";

/** Catalog item as sent to client components. */
export interface CatalogItem {
  id: string;
  code: string;
  name: string;
  description: string | null;
  category: string;
  itemType: ItemType;
  basePrice: number;
  priceDisplay: string;
  isPriceFlexible: boolean;
  durationMins: number;
  pctOrHsCode: string;
  customTaxRate: number | null;
  isActive: boolean;
}

export interface StaffOption {
  id: string;
  name: string;
  role: string;
}

export const catalogItemSelect = {
  id: true,
  code: true,
  name: true,
  description: true,
  category: true,
  itemType: true,
  basePrice: true,
  priceDisplay: true,
  isPriceFlexible: true,
  durationMins: true,
  pctOrHsCode: true,
  customTaxRate: true,
  isActive: true,
} as const;

/** Display order of categories (unknown categories sort after these). */
export const CATEGORY_ORDER = [
  "Hair Styling & Cuts",
  "Wash & Treatments",
  "Dye / Highlights",
  "Facials & Skin Care",
  "Waxing / Threading",
  "Manicure & Pedicure",
  "Body Services",
  "Retail Products",
];

export function sortCategories(categories: string[]): string[] {
  return [...categories].sort((a, b) => {
    const ia = CATEGORY_ORDER.indexOf(a);
    const ib = CATEGORY_ORDER.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.localeCompare(b);
  });
}

export const PAYMENT_LABELS = {
  CASH: "Cash",
  CARD: "Card",
  JAZZCASH_EASYPAISA: "JazzCash / EasyPaisa",
  BANK_TRANSFER: "Bank Transfer",
} as const;
