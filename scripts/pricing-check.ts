/* Quick self-check for the pricing engine: `npm run test:pricing` */
import assert from "node:assert/strict";
import { calculateBill, type TaxConfig } from "../src/lib/pricing-tax";

const cfg: TaxConfig = { serviceTaxRate: 5, goodsTaxRate: 18, taxInclusivePricing: false };

// 1. Per-foil balayage × 3 @ 2,500 → 7,500 + 5% = 7,875
let r = calculateBill([{ lineId: "a", itemType: "SERVICE", quantity: 3, unitPrice: 2500 }], cfg);
assert.equal(r.subtotal, 7500);
assert.equal(r.praServiceTaxAmount, 375);
assert.equal(r.grandTotal, 7875);

// 2. Haircut overridden to 4,500 + retail serum 2,000 (18%)
r = calculateBill(
  [
    { lineId: "a", itemType: "SERVICE", quantity: 1, unitPrice: 4500 },
    { lineId: "b", itemType: "RETAIL_PRODUCT", quantity: 1, unitPrice: 2000 },
  ],
  cfg,
);
assert.equal(r.praServiceTaxAmount, 225);
assert.equal(r.fbrGoodsTaxAmount, 360);
assert.equal(r.grandTotal, 7085);

// 3. Line discount + 10% bill discount, allocated proportionally
r = calculateBill(
  [
    { lineId: "a", itemType: "SERVICE", quantity: 1, unitPrice: 8500, lineDiscount: 500 }, // 8,000
    { lineId: "b", itemType: "RETAIL_PRODUCT", quantity: 1, unitPrice: 2000 }, // 2,000
  ],
  cfg,
  { type: "PERCENT", value: 10 },
);
assert.equal(r.itemDiscountsTotal, 500);
assert.equal(r.billDiscountAmount, 1000);
assert.equal(r.lines[0].billDiscountShare, 800);
assert.equal(r.lines[1].billDiscountShare, 200);
assert.equal(r.netTaxableServices, 7200);
assert.equal(r.netTaxableGoods, 1800);
assert.equal(r.praServiceTaxAmount, 360);
assert.equal(r.fbrGoodsTaxAmount, 324);
assert.equal(r.grandTotal, 9684);

// 4. Uneven allocation still sums exactly
r = calculateBill(
  [
    { lineId: "a", itemType: "SERVICE", quantity: 1, unitPrice: 300 },
    { lineId: "b", itemType: "SERVICE", quantity: 1, unitPrice: 300 },
    { lineId: "c", itemType: "SERVICE", quantity: 1, unitPrice: 300 },
  ],
  cfg,
  { type: "AMOUNT", value: 100 },
);
const shareSum = r.lines.reduce((a, l) => a + l.billDiscountShare, 0);
assert.equal(Math.round(shareSum * 100), 10000);

// 5. Tax-inclusive pricing: 1,050 incl. 5% → 1,000 + 50
r = calculateBill(
  [{ lineId: "a", itemType: "SERVICE", quantity: 1, unitPrice: 1050 }],
  { ...cfg, taxInclusivePricing: true },
);
assert.equal(r.netTaxableServices, 1000);
assert.equal(r.praServiceTaxAmount, 50);
assert.equal(r.grandTotal, 1050);

// 6. Discounts can never exceed the bill
r = calculateBill(
  [{ lineId: "a", itemType: "SERVICE", quantity: 1, unitPrice: 500, lineDiscount: 900 }],
  cfg,
  { type: "AMOUNT", value: 5000 },
);
assert.equal(r.grandTotal, 0);

console.log("pricing-tax: all checks passed");
