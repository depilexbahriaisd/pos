"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { PaymentMethod } from "@prisma/client";
import { calculateBill, formatPKR, type BillDiscountType, type TaxConfig } from "@/lib/pricing-tax";
import { PAYMENT_LABELS, type CatalogItem, type StaffOption } from "@/lib/types";
import { createInvoice } from "@/app/actions/checkout";
import { formatPhoneInput } from "@/lib/phone";
import { syncViaLocalSfd } from "@/lib/local-sfd";
import ClientLookup from "@/components/clients/ClientLookup";

interface CartLine {
  lineId: string;
  item: CatalogItem;
  quantity: number;
  unitPrice: number;
  lineDiscount: number;
  staffId: string | null;
}

interface Props {
  items: CatalogItem[];
  staff: StaffOption[];
  categories: string[];
  taxConfig: TaxConfig;
  branchName: string;
  /** Appointment sent from the schedule board ("Send to POS Cart"). */
  preload?: PosPreload | null;
}

export interface PosPreload {
  appointmentId: string;
  label: string;
  clientName: string;
  clientPhone: string;
  /** Booked services that are no longer in the active catalog. */
  missing: number;
  lines: { itemId: string; staffId: string | null }[];
}

function preloadCart(preload: PosPreload | null | undefined, items: CatalogItem[], staff: StaffOption[]): CartLine[] {
  if (!preload) return [];
  const cart: CartLine[] = [];
  for (const l of preload.lines) {
    const item = items.find((i) => i.id === l.itemId);
    if (!item) continue;
    cart.push({
      lineId: `L${cart.length + 1}`,
      item,
      quantity: 1,
      unitPrice: item.basePrice,
      lineDiscount: 0,
      staffId: staff.some((s) => s.id === l.staffId) ? l.staffId : null,
    });
  }
  return cart;
}

const ALL = "All";

function toNumber(value: string): number {
  const n = Number.parseFloat(value);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

export default function PosTerminal({ items, staff, categories, taxConfig, branchName, preload }: Props) {
  const router = useRouter();
  const nextId = useRef((preload?.lines.length ?? 0) + 1);
  const [appointment, setAppointment] = useState(preload ?? null);
  const [category, setCategory] = useState<string>(ALL);
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState<CartLine[]>(() => preloadCart(preload, items, staff));
  const [billDiscountType, setBillDiscountType] = useState<BillDiscountType>("AMOUNT");
  const [billDiscountValue, setBillDiscountValue] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("CASH");
  const [clientName, setClientName] = useState(preload?.clientName ?? "");
  const [clientPhone, setClientPhone] = useState(formatPhoneInput(preload?.clientPhone ?? ""));
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((i) => {
      if (category !== ALL && i.category !== category) return false;
      if (!q) return true;
      return (
        i.name.toLowerCase().includes(q) ||
        i.code.toLowerCase().includes(q) ||
        (i.description ?? "").toLowerCase().includes(q)
      );
    });
  }, [items, category, search]);

  const bill = useMemo(
    () =>
      calculateBill(
        cart.map((l) => ({
          lineId: l.lineId,
          itemType: l.item.itemType,
          quantity: l.quantity,
          unitPrice: l.unitPrice,
          lineDiscount: l.lineDiscount,
          customTaxRate: l.item.customTaxRate,
        })),
        taxConfig,
        { type: billDiscountType, value: billDiscountValue },
      ),
    [cart, taxConfig, billDiscountType, billDiscountValue],
  );
  const pricedById = useMemo(() => new Map(bill.lines.map((l) => [l.lineId, l])), [bill]);

  const praRates = [...new Set(bill.lines.filter((l) => l.taxAuthority === "PRA").map((l) => l.taxRate))];
  const fbrRates = [...new Set(bill.lines.filter((l) => l.taxAuthority === "FBR").map((l) => l.taxRate))];
  const rateLabel = (rates: number[], fallback: number) => (rates.length > 1 ? "mixed" : `${rates[0] ?? fallback}%`);

  function addItem(item: CatalogItem) {
    setError(null);
    setCart((prev) => {
      const existing = prev.find((l) => l.item.id === item.id && !item.isPriceFlexible);
      if (existing) {
        return prev.map((l) => (l.lineId === existing.lineId ? { ...l, quantity: l.quantity + 1 } : l));
      }
      const lineId = `L${nextId.current++}`;
      return [...prev, { lineId, item, quantity: 1, unitPrice: item.basePrice, lineDiscount: 0, staffId: null }];
    });
  }

  function updateLine(lineId: string, patch: Partial<CartLine>) {
    setCart((prev) => prev.map((l) => (l.lineId === lineId ? { ...l, ...patch } : l)));
  }

  function removeLine(lineId: string) {
    setCart((prev) => prev.filter((l) => l.lineId !== lineId));
  }

  function clearSale() {
    setCart([]);
    setBillDiscountValue(0);
    setClientName("");
    setClientPhone("");
    setPaymentMethod("CASH");
    setError(null);
    setAppointment(null);
  }

  function checkout() {
    if (!cart.length) return;
    setError(null);
    startTransition(async () => {
      const result = await createInvoice({
        lines: cart.map((l) => ({
          lineId: l.lineId,
          serviceItemId: l.item.id,
          quantity: l.quantity,
          unitPrice: l.unitPrice,
          lineDiscount: l.lineDiscount,
          staffId: l.staffId,
        })),
        billDiscount: billDiscountValue > 0 ? { type: billDiscountType, value: billDiscountValue } : null,
        paymentMethod,
        client: clientPhone.trim() ? { name: clientName, phone: clientPhone } : null,
        appointmentId: appointment?.appointmentId ?? null,
      });
      if (result.ok) {
        // Local SFD mode: fiscalise on this PC before printing. Never blocks the sale.
        if (result.localSfd) await syncViaLocalSfd(result.invoiceId);
        clearSale();
        router.push(`/invoices/${result.invoiceId}?print=1`);
      } else {
        setError(result.error);
      }
    });
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_460px]">
      {/* ---------------- Catalog ---------------- */}
      <section className="min-w-0">
        <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search services or code… (e.g. keratin, HC-02)"
            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/30"
            autoFocus
          />
          <span className="shrink-0 text-xs text-gray-500">{branchName}</span>
        </div>

        <div className="mb-3 flex gap-2 overflow-x-auto pb-1">
          {[ALL, ...categories].map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCategory(c)}
              className={`whitespace-nowrap rounded-full border px-3 py-1.5 text-sm font-medium transition ${
                category === c
                  ? "border-brand bg-brand text-white"
                  : "border-gray-300 bg-white text-gray-700 hover:border-brand hover:text-brand-dark"
              }`}
            >
              {c}
            </button>
          ))}
        </div>

        {visibleItems.length === 0 ? (
          <p className="rounded-lg border border-dashed border-gray-300 bg-white p-8 text-center text-sm text-gray-500">
            No services match your search.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
            {visibleItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => addItem(item)}
                className="flex flex-col rounded-lg border border-gray-200 bg-white p-3 text-left shadow-sm transition hover:border-brand hover:shadow-md active:scale-[0.98]"
              >
                <span className="flex items-start justify-between gap-2">
                  <span className="text-sm font-semibold leading-snug">{item.name}</span>
                  <span className="shrink-0 font-mono text-[10px] text-gray-400">{item.code}</span>
                </span>
                {item.description && (
                  <span className="mt-1 line-clamp-2 text-xs text-gray-500">{item.description}</span>
                )}
                <span className="mt-auto pt-2">
                  <span className="block text-sm font-bold text-brand-dark">{item.priceDisplay}</span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] text-gray-500">
                    {item.durationMins > 0 && <span>{item.durationMins} min</span>}
                    {item.isPriceFlexible && (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 font-medium text-amber-800">flexible</span>
                    )}
                    {item.itemType === "RETAIL_PRODUCT" && (
                      <span className="rounded bg-sky-100 px-1.5 py-0.5 font-medium text-sky-800">retail</span>
                    )}
                  </span>
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* ---------------- Cart ---------------- */}
      <aside className="flex flex-col rounded-xl border border-gray-200 bg-white shadow-sm lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)]">
        <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3">
          <h2 className="font-semibold">Current Sale</h2>
          {cart.length > 0 && (
            <button type="button" onClick={clearSale} className="text-xs font-medium text-red-600 hover:underline">
              Clear
            </button>
          )}
        </div>

        {appointment && (
          <div className="border-b border-gray-200 bg-brand-light px-4 py-2 text-xs text-gray-700">
            <span className="font-semibold text-brand-dark">From appointment:</span> {appointment.label}
            {appointment.missing > 0 && (
              <span className="mt-0.5 block text-amber-700">
                {appointment.missing} booked service{appointment.missing === 1 ? " is" : "s are"} no longer in the catalog and
                {appointment.missing === 1 ? " was" : " were"} not added.
              </span>
            )}
          </div>
        )}

        <div className="flex-1 space-y-2 overflow-y-auto px-4 py-3">
          {cart.length === 0 && (
            <p className="py-10 text-center text-sm text-gray-400">Tap a service to add it to the sale.</p>
          )}
          {cart.map((line) => {
            const priced = pricedById.get(line.lineId);
            const belowMin = line.item.isPriceFlexible && line.unitPrice < line.item.basePrice;
            return (
              <div key={line.lineId} className="rounded-lg border border-gray-200 p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{line.item.name}</p>
                    <p className="text-xs text-gray-500">
                      {line.item.code} · {line.item.priceDisplay} ·{" "}
                      {priced?.taxAuthority === "FBR" ? "FBR" : "PRA"} {priced?.taxRate ?? 0}%
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeLine(line.lineId)}
                    className="rounded px-1.5 text-lg leading-none text-gray-400 hover:bg-red-50 hover:text-red-600"
                    aria-label={`Remove ${line.item.name}`}
                  >
                    ×
                  </button>
                </div>

                <div className="mt-2 grid grid-cols-[auto_1fr_1fr] items-end gap-2">
                  <div>
                    <label className="block text-[11px] text-gray-500">Qty</label>
                    <div className="flex items-center rounded-md border border-gray-300">
                      <button
                        type="button"
                        onClick={() => updateLine(line.lineId, { quantity: Math.max(1, line.quantity - 1) })}
                        className="px-2 py-1 text-gray-600 hover:bg-gray-100"
                        aria-label="Decrease quantity"
                      >
                        −
                      </button>
                      <input
                        type="number"
                        min={1}
                        value={line.quantity}
                        onChange={(e) =>
                          updateLine(line.lineId, { quantity: Math.max(1, Math.floor(toNumber(e.target.value)) || 1) })
                        }
                        className="w-10 border-x border-gray-300 py-1 text-center text-sm outline-none"
                        aria-label="Quantity"
                      />
                      <button
                        type="button"
                        onClick={() => updateLine(line.lineId, { quantity: line.quantity + 1 })}
                        className="px-2 py-1 text-gray-600 hover:bg-gray-100"
                        aria-label="Increase quantity"
                      >
                        +
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] text-gray-500">
                      Unit price {line.item.isPriceFlexible ? "(editable)" : ""}
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={50}
                      value={line.unitPrice}
                      readOnly={!line.item.isPriceFlexible}
                      onChange={(e) => updateLine(line.lineId, { unitPrice: toNumber(e.target.value) })}
                      className={`w-full rounded-md border px-2 py-1 text-sm outline-none ${
                        line.item.isPriceFlexible
                          ? "border-amber-400 bg-amber-50 focus:ring-2 focus:ring-amber-300"
                          : "border-gray-200 bg-gray-50 text-gray-600"
                      }`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-gray-500">Line discount (Rs.)</label>
                    <input
                      type="number"
                      min={0}
                      step={50}
                      value={line.lineDiscount || ""}
                      placeholder="0"
                      onChange={(e) => updateLine(line.lineId, { lineDiscount: toNumber(e.target.value) })}
                      className="w-full rounded-md border border-gray-300 px-2 py-1 text-sm outline-none focus:border-brand"
                    />
                  </div>
                </div>
                {belowMin && (
                  <p className="mt-1 text-[11px] text-amber-700">Below listed starting price ({line.item.priceDisplay}).</p>
                )}

                <div className="mt-2 flex items-center justify-between gap-2">
                  <select
                    value={line.staffId ?? ""}
                    onChange={(e) => updateLine(line.lineId, { staffId: e.target.value || null })}
                    className="min-w-0 flex-1 rounded-md border border-gray-300 bg-white px-2 py-1 text-xs outline-none focus:border-brand"
                    aria-label="Assign stylist"
                  >
                    <option value="">— Assign stylist —</option>
                    {staff.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.role})
                      </option>
                    ))}
                  </select>
                  <span className="shrink-0 text-right text-sm font-semibold">
                    {formatPKR(priced?.grossAmount ?? 0)}
                    {priced && priced.itemDiscount > 0 && (
                      <span className="block text-[11px] font-normal text-red-600">−{formatPKR(priced.itemDiscount)}</span>
                    )}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* ---------------- Totals & payment ---------------- */}
        <div className="space-y-3 border-t border-gray-200 px-4 py-3">
          <ClientLookup
            name={clientName}
            phone={clientPhone}
            onChange={(c) => {
              setClientName(c.name);
              setClientPhone(c.phone);
            }}
            newClientHint="saved to Clients at checkout."
          />

          <div className="flex items-center gap-2">
            <span className="text-sm text-gray-600">Bill discount</span>
            <div className="flex overflow-hidden rounded-md border border-gray-300 text-xs">
              {(["AMOUNT", "PERCENT"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setBillDiscountType(t)}
                  className={`px-2 py-1.5 ${billDiscountType === t ? "bg-brand text-white" : "bg-white text-gray-600"}`}
                >
                  {t === "AMOUNT" ? "Rs." : "%"}
                </button>
              ))}
            </div>
            <input
              type="number"
              min={0}
              max={billDiscountType === "PERCENT" ? 100 : undefined}
              value={billDiscountValue || ""}
              placeholder="0"
              onChange={(e) => setBillDiscountValue(toNumber(e.target.value))}
              className="w-24 flex-1 rounded-md border border-gray-300 px-2 py-1.5 text-sm outline-none focus:border-brand"
            />
          </div>

          <dl className="space-y-1 text-sm">
            <Row label="Subtotal" value={formatPKR(bill.subtotal)} />
            {bill.itemDiscountsTotal > 0 && (
              <Row label="Item discounts" value={`−${formatPKR(bill.itemDiscountsTotal)}`} className="text-red-600" />
            )}
            {bill.billDiscountAmount > 0 && (
              <Row
                label={`Bill discount${billDiscountType === "PERCENT" ? ` (${Math.min(billDiscountValue, 100)}%)` : ""}`}
                value={`−${formatPKR(bill.billDiscountAmount)}`}
                className="text-red-600"
              />
            )}
            {bill.netTaxableServices > 0 && <Row label="Taxable services" value={formatPKR(bill.netTaxableServices)} muted />}
            {bill.netTaxableGoods > 0 && <Row label="Taxable goods" value={formatPKR(bill.netTaxableGoods)} muted />}
            <Row
              label={`PRA Service Tax (${rateLabel(praRates, taxConfig.serviceTaxRate)})`}
              value={formatPKR(bill.praServiceTaxAmount)}
            />
            <Row
              label={`FBR Product GST (${rateLabel(fbrRates, taxConfig.goodsTaxRate)})`}
              value={formatPKR(bill.fbrGoodsTaxAmount)}
            />
            {taxConfig.taxInclusivePricing && (
              <p className="text-[11px] text-gray-500">Prices are tax-inclusive; tax shown is included in the total.</p>
            )}
            <div className="flex items-baseline justify-between border-t border-gray-200 pt-2">
              <dt className="font-semibold">Grand Total</dt>
              <dd className="text-xl font-bold text-brand-dark">{formatPKR(bill.grandTotal)}</dd>
            </div>
          </dl>

          <div className="grid grid-cols-2 gap-1.5">
            {(Object.keys(PAYMENT_LABELS) as PaymentMethod[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setPaymentMethod(m)}
                className={`rounded-md border px-2 py-1.5 text-xs font-medium ${
                  paymentMethod === m ? "border-brand bg-brand-light text-brand-dark" : "border-gray-300 text-gray-600"
                }`}
              >
                {PAYMENT_LABELS[m]}
              </button>
            ))}
          </div>

          {error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

          <button
            type="button"
            onClick={checkout}
            disabled={!cart.length || isPending}
            className="w-full rounded-lg bg-brand py-3 text-base font-semibold text-white transition hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isPending ? "Saving…" : `Charge ${formatPKR(bill.grandTotal)}`}
          </button>
        </div>
      </aside>
    </div>
  );
}

function Row({
  label,
  value,
  className = "",
  muted = false,
}: {
  label: string;
  value: string;
  className?: string;
  muted?: boolean;
}) {
  return (
    <div className={`flex justify-between ${muted ? "text-xs text-gray-500" : ""} ${className}`}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
