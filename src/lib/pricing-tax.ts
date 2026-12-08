/**
 * Pricing & tax engine — pure functions, no I/O.
 *
 * All arithmetic is done in integer paisa (1 PKR = 100 paisa) so that
 * line figures always sum exactly to the bill totals. Results are returned
 * in PKR rounded to 2 decimals.
 *
 * Tax rules:
 *   SERVICE        → PRA (Punjab Revenue Authority) at settings.serviceTaxRate (5%)
 *   RETAIL_PRODUCT → FBR (Federal Board of Revenue) at settings.goodsTaxRate   (18%)
 * The rate does not depend on payment method. An item's customTaxRate, when
 * set, overrides the default rate but not the authority.
 */

export type ItemType = "SERVICE" | "RETAIL_PRODUCT";
export type TaxAuthority = "PRA" | "FBR";
export type BillDiscountType = "AMOUNT" | "PERCENT";

export interface TaxConfig {
  /** PRA service tax rate in percent, e.g. 5 */
  serviceTaxRate: number;
  /** FBR goods GST rate in percent, e.g. 18 */
  goodsTaxRate: number;
  /** true → catalog/cart prices already include tax; false → tax is added on top */
  taxInclusivePricing: boolean;
}

export interface CartLineInput {
  /** Client-side identifier of the cart line (same item may appear twice). */
  lineId: string;
  itemType: ItemType;
  quantity: number;
  /** Unit price in PKR (may be overridden for flexible items). */
  unitPrice: number;
  /** Line-level discount in PKR for the whole line (not per unit). */
  lineDiscount?: number;
  /** Optional per-item tax rate override in percent. */
  customTaxRate?: number | null;
}

export interface BillDiscountInput {
  type: BillDiscountType;
  /** PKR amount when type is AMOUNT, percent (0–100) when type is PERCENT. */
  value: number;
}

export interface PricedLine {
  lineId: string;
  itemType: ItemType;
  quantity: number;
  unitPrice: number;
  /** quantity × unitPrice */
  grossAmount: number;
  /** Line-level discount actually applied (clamped to gross). */
  itemDiscount: number;
  /** This line's proportional share of the bill discount. */
  billDiscountShare: number;
  /** itemDiscount + billDiscountShare */
  totalDiscount: number;
  /** Value on which tax is charged (excludes tax). */
  taxableAmount: number;
  taxAuthority: TaxAuthority;
  taxRate: number;
  taxAmount: number;
  /** taxableAmount + taxAmount — what the client pays for this line. */
  lineTotal: number;
}

export interface PricingResult {
  lines: PricedLine[];
  /** Sum of gross line amounts before any discount. */
  subtotal: number;
  itemDiscountsTotal: number;
  billDiscountAmount: number;
  totalDiscount: number;
  netTaxableServices: number;
  netTaxableGoods: number;
  praServiceTaxAmount: number;
  fbrGoodsTaxAmount: number;
  totalTaxAmount: number;
  grandTotal: number;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** PKR → integer paisa. */
export function toPaisa(pkr: number): number {
  if (!Number.isFinite(pkr)) return 0;
  return Math.round(pkr * 100);
}

/** Integer paisa → PKR (2 decimals). */
export function fromPaisa(paisa: number): number {
  return paisa / 100;
}

/** Round a PKR amount to 2 decimal places. */
export function roundPKR(pkr: number): number {
  return fromPaisa(toPaisa(pkr));
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(Math.max(n, min), max);
}

/** Tax authority for an item type. */
export function taxAuthorityFor(itemType: ItemType): TaxAuthority {
  return itemType === "SERVICE" ? "PRA" : "FBR";
}

/** Effective tax rate (percent) for an item. */
export function taxRateFor(
  itemType: ItemType,
  config: TaxConfig,
  customTaxRate?: number | null,
): number {
  if (customTaxRate !== null && customTaxRate !== undefined && Number.isFinite(customTaxRate)) {
    return Math.max(0, customTaxRate);
  }
  return itemType === "SERVICE" ? config.serviceTaxRate : config.goodsTaxRate;
}

/**
 * Split `total` paisa across `weights` proportionally using the
 * largest-remainder method so the parts sum exactly to `total`.
 */
export function allocateProportionally(total: number, weights: number[]): number[] {
  const weightSum = weights.reduce((a, b) => a + b, 0);
  if (total <= 0 || weightSum <= 0) return weights.map(() => 0);

  const raw = weights.map((w) => (total * w) / weightSum);
  const parts = raw.map((r) => Math.floor(r));
  let remainder = total - parts.reduce((a, b) => a + b, 0);

  const order = raw
    .map((r, i) => ({ i, frac: r - Math.floor(r) }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);

  for (const { i } of order) {
    if (remainder <= 0) break;
    if (weights[i] > 0) {
      parts[i] += 1;
      remainder -= 1;
    }
  }
  return parts;
}

/** Bill discount in paisa, clamped to [0, base]. */
export function resolveBillDiscount(basePaisa: number, discount?: BillDiscountInput | null): number {
  if (!discount || basePaisa <= 0 || !Number.isFinite(discount.value) || discount.value <= 0) {
    return 0;
  }
  if (discount.type === "PERCENT") {
    const pct = clamp(discount.value, 0, 100);
    return clamp(Math.round((basePaisa * pct) / 100), 0, basePaisa);
  }
  return clamp(toPaisa(discount.value), 0, basePaisa);
}

// ---------------------------------------------------------------------------
// Main calculation
// ---------------------------------------------------------------------------

export function calculateBill(
  lines: CartLineInput[],
  config: TaxConfig,
  billDiscount?: BillDiscountInput | null,
): PricingResult {
  // 1. Gross and item discounts (paisa).
  const stage1 = lines.map((line) => {
    const quantity = Math.max(0, Math.floor(line.quantity));
    const unitPaisa = Math.max(0, toPaisa(line.unitPrice));
    const grossPaisa = unitPaisa * quantity;
    const itemDiscPaisa = clamp(toPaisa(line.lineDiscount ?? 0), 0, grossPaisa);
    return { line, quantity, unitPaisa, grossPaisa, itemDiscPaisa, afterItemPaisa: grossPaisa - itemDiscPaisa };
  });

  // 2. Bill discount, allocated proportionally to each line's post-item-discount value.
  const baseForBill = stage1.reduce((a, s) => a + s.afterItemPaisa, 0);
  const billDiscPaisa = resolveBillDiscount(baseForBill, billDiscount);
  const shares = allocateProportionally(
    billDiscPaisa,
    stage1.map((s) => s.afterItemPaisa),
  );

  // 3. Tax per line.
  const priced: PricedLine[] = [];
  let subtotal = 0;
  let itemDisc = 0;
  let netServices = 0;
  let netGoods = 0;
  let praTax = 0;
  let fbrTax = 0;
  let grand = 0;

  stage1.forEach((s, idx) => {
    const share = shares[idx];
    const netPaisa = s.afterItemPaisa - share; // amount charged before/including tax
    const taxRate = taxRateFor(s.line.itemType, config, s.line.customTaxRate);
    const authority = taxAuthorityFor(s.line.itemType);

    let taxablePaisa: number;
    let taxPaisa: number;
    if (config.taxInclusivePricing) {
      // Price includes tax → back out the tax component.
      taxablePaisa = Math.round((netPaisa * 100) / (100 + taxRate));
      taxPaisa = netPaisa - taxablePaisa;
    } else {
      taxablePaisa = netPaisa;
      taxPaisa = Math.round((netPaisa * taxRate) / 100);
    }
    const lineTotalPaisa = taxablePaisa + taxPaisa;

    subtotal += s.grossPaisa;
    itemDisc += s.itemDiscPaisa;
    grand += lineTotalPaisa;
    if (authority === "PRA") {
      netServices += taxablePaisa;
      praTax += taxPaisa;
    } else {
      netGoods += taxablePaisa;
      fbrTax += taxPaisa;
    }

    priced.push({
      lineId: s.line.lineId,
      itemType: s.line.itemType,
      quantity: s.quantity,
      unitPrice: fromPaisa(s.unitPaisa),
      grossAmount: fromPaisa(s.grossPaisa),
      itemDiscount: fromPaisa(s.itemDiscPaisa),
      billDiscountShare: fromPaisa(share),
      totalDiscount: fromPaisa(s.itemDiscPaisa + share),
      taxableAmount: fromPaisa(taxablePaisa),
      taxAuthority: authority,
      taxRate,
      taxAmount: fromPaisa(taxPaisa),
      lineTotal: fromPaisa(lineTotalPaisa),
    });
  });

  return {
    lines: priced,
    subtotal: fromPaisa(subtotal),
    itemDiscountsTotal: fromPaisa(itemDisc),
    billDiscountAmount: fromPaisa(billDiscPaisa),
    totalDiscount: fromPaisa(itemDisc + billDiscPaisa),
    netTaxableServices: fromPaisa(netServices),
    netTaxableGoods: fromPaisa(netGoods),
    praServiceTaxAmount: fromPaisa(praTax),
    fbrGoodsTaxAmount: fromPaisa(fbrTax),
    totalTaxAmount: fromPaisa(praTax + fbrTax),
    grandTotal: fromPaisa(grand),
  };
}

/** "Rs. 12,345" or "Rs. 12,345.50" */
export function formatPKR(amount: number): string {
  const rounded = roundPKR(amount);
  const hasFraction = Math.abs(rounded % 1) > 0.0001;
  return `Rs. ${rounded.toLocaleString("en-PK", {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
}
