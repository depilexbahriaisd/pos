"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { formatPKR } from "@/lib/pricing-tax";
import type { CatalogItem } from "@/lib/types";
import { saveServiceItem, setServiceItemActive, type ServiceItemInput } from "@/app/actions/catalog";

interface Props {
  items: CatalogItem[];
  categories: string[];
  serviceTaxRate: number;
  goodsTaxRate: number;
}

type FormState = Omit<ServiceItemInput, "basePrice" | "durationMins" | "customTaxRate"> & {
  basePrice: string;
  durationMins: string;
  customTaxRate: string;
};

const EMPTY_FORM: FormState = {
  code: "",
  name: "",
  description: "",
  category: "",
  itemType: "SERVICE",
  basePrice: "",
  priceDisplay: "",
  isPriceFlexible: false,
  durationMins: "30",
  pctOrHsCode: "9810.0000",
  customTaxRate: "",
  isActive: true,
};

function toForm(item: CatalogItem): FormState {
  return {
    id: item.id,
    code: item.code,
    name: item.name,
    description: item.description ?? "",
    category: item.category,
    itemType: item.itemType,
    basePrice: String(item.basePrice),
    priceDisplay: item.priceDisplay,
    isPriceFlexible: item.isPriceFlexible,
    durationMins: String(item.durationMins),
    pctOrHsCode: item.pctOrHsCode,
    customTaxRate: item.customTaxRate === null ? "" : String(item.customTaxRate),
    isActive: item.isActive,
  };
}

const inputCls =
  "w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20";

export default function CatalogManager({ items, categories, serviceTaxRate, goodsTaxRate }: Props) {
  const router = useRouter();
  const [filter, setFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [showInactive, setShowInactive] = useState(true);
  const [form, setForm] = useState<FormState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter(
      (i) =>
        (filter === "All" || i.category === filter) &&
        (showInactive || i.isActive) &&
        (!q || i.name.toLowerCase().includes(q) || i.code.toLowerCase().includes(q)),
    );
  }, [items, filter, search, showInactive]);

  const effectiveRate = (i: CatalogItem) =>
    i.customTaxRate ?? (i.itemType === "SERVICE" ? serviceTaxRate : goodsTaxRate);

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((f) => (f ? { ...f, [key]: value } : f));
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setError(null);
    const payload: ServiceItemInput = {
      ...form,
      basePrice: Number.parseFloat(form.basePrice),
      durationMins: Number.parseInt(form.durationMins || "0", 10),
      customTaxRate: form.customTaxRate.trim() === "" ? null : Number.parseFloat(form.customTaxRate),
    };
    startTransition(async () => {
      const res = await saveServiceItem(payload);
      if (res.ok) {
        setForm(null);
        router.refresh();
      } else {
        setError(res.error);
      }
    });
  }

  function toggle(item: CatalogItem) {
    startTransition(async () => {
      await setServiceItemActive(item.id, !item.isActive);
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">Services, Prices &amp; Taxes</h1>
          <p className="text-sm text-gray-500">
            Services: PRA {serviceTaxRate}% · Retail products: FBR GST {goodsTaxRate}% · {items.length} items
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setError(null);
            setForm({ ...EMPTY_FORM, category: filter !== "All" ? filter : "" });
          }}
          className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark"
        >
          + Add item
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name or code"
          className={`${inputCls} max-w-xs bg-white`}
        />
        <select value={filter} onChange={(e) => setFilter(e.target.value)} className={`${inputCls} w-auto bg-white`}>
          <option>All</option>
          {categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <label className="flex items-center gap-1.5 text-sm text-gray-600">
          <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
          Show inactive
        </label>
      </div>

      <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-xs uppercase text-gray-500">
            <tr>
              <th className="px-3 py-2">Code</th>
              <th className="px-3 py-2">Name</th>
              <th className="px-3 py-2">Category</th>
              <th className="px-3 py-2">Type</th>
              <th className="px-3 py-2 text-right">Base price</th>
              <th className="px-3 py-2">Shown as</th>
              <th className="px-3 py-2 text-right">Tax</th>
              <th className="px-3 py-2 text-right">Mins</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {rows.map((i) => (
              <tr key={i.id} className={`border-t border-gray-100 ${i.isActive ? "" : "opacity-50"}`}>
                <td className="px-3 py-2 font-mono text-xs">{i.code}</td>
                <td className="px-3 py-2">
                  <span className="font-medium">{i.name}</span>
                  {i.isPriceFlexible && (
                    <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                      flexible
                    </span>
                  )}
                </td>
                <td className="px-3 py-2 text-gray-600">{i.category}</td>
                <td className="px-3 py-2 text-xs">{i.itemType === "SERVICE" ? "Service" : "Retail"}</td>
                <td className="px-3 py-2 text-right">{formatPKR(i.basePrice)}</td>
                <td className="px-3 py-2 text-gray-600">{i.priceDisplay}</td>
                <td className="whitespace-nowrap px-3 py-2 text-right">
                  {i.itemType === "SERVICE" ? "PRA" : "FBR"} {effectiveRate(i)}%
                  {i.customTaxRate !== null && <span className="text-[10px] text-amber-700"> (custom)</span>}
                </td>
                <td className="px-3 py-2 text-right">{i.durationMins}</td>
                <td className="px-3 py-2">
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => toggle(i)}
                    className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                      i.isActive ? "bg-green-100 text-green-800" : "bg-gray-200 text-gray-600"
                    }`}
                  >
                    {i.isActive ? "Active" : "Inactive"}
                  </button>
                </td>
                <td className="px-3 py-2 text-right">
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setForm(toForm(i));
                    }}
                    className="text-sm font-medium text-brand-dark hover:underline"
                  >
                    Edit
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* ---------------- Edit / create dialog ---------------- */}
      {form && (
        <div className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-black/40 p-4" role="dialog" aria-modal>
          <form onSubmit={submit} className="my-8 w-full max-w-2xl space-y-3 rounded-xl bg-white p-5 shadow-xl">
            <h2 className="text-lg font-semibold">{form.id ? `Edit ${form.code}` : "Add item"}</h2>

            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Code *">
                <input required value={form.code} onChange={(e) => set("code", e.target.value)} className={inputCls} />
              </Field>
              <Field label="Name *" className="sm:col-span-2">
                <input required value={form.name} onChange={(e) => set("name", e.target.value)} className={inputCls} />
              </Field>
              <Field label="Category *" className="sm:col-span-2">
                <input
                  required
                  list="categories"
                  value={form.category}
                  onChange={(e) => set("category", e.target.value)}
                  className={inputCls}
                />
                <datalist id="categories">
                  {categories.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </Field>
              <Field label="Type">
                <select
                  value={form.itemType}
                  onChange={(e) => {
                    const t = e.target.value as FormState["itemType"];
                    setForm((f) =>
                      f
                        ? {
                            ...f,
                            itemType: t,
                            pctOrHsCode: t === "SERVICE" && !f.pctOrHsCode ? "9810.0000" : f.pctOrHsCode,
                          }
                        : f,
                    );
                  }}
                  className={inputCls}
                >
                  <option value="SERVICE">Service (PRA {serviceTaxRate}%)</option>
                  <option value="RETAIL_PRODUCT">Retail product (FBR {goodsTaxRate}%)</option>
                </select>
              </Field>
              <Field label="Base price (Rs.) *">
                <input
                  required
                  type="number"
                  min={0}
                  step="any"
                  value={form.basePrice}
                  onChange={(e) => set("basePrice", e.target.value)}
                  className={inputCls}
                />
              </Field>
              <Field label="Price shown on menu" className="sm:col-span-2">
                <input
                  value={form.priceDisplay}
                  onChange={(e) => set("priceDisplay", e.target.value)}
                  placeholder='e.g. "Rs. 3,500 – 5,500" or "Starting Rs. 18,000"'
                  className={inputCls}
                />
              </Field>
              <Field label="Duration (mins)">
                <input
                  type="number"
                  min={0}
                  value={form.durationMins}
                  onChange={(e) => set("durationMins", e.target.value)}
                  className={inputCls}
                />
              </Field>
              <Field label="PCT / HS code">
                <input value={form.pctOrHsCode} onChange={(e) => set("pctOrHsCode", e.target.value)} className={inputCls} />
              </Field>
              <Field label="Custom tax rate % (blank = default)">
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="any"
                  value={form.customTaxRate}
                  onChange={(e) => set("customTaxRate", e.target.value)}
                  placeholder={String(form.itemType === "SERVICE" ? serviceTaxRate : goodsTaxRate)}
                  className={inputCls}
                />
              </Field>
              <Field label="Description" className="sm:col-span-3">
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => set("description", e.target.value)}
                  className={inputCls}
                />
              </Field>
            </div>

            <div className="flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={form.isPriceFlexible}
                  onChange={(e) => set("isPriceFlexible", e.target.checked)}
                />
                Flexible price (range / &quot;starting&quot; / per-foil — editable at checkout)
              </label>
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={form.isActive} onChange={(e) => set("isActive", e.target.checked)} />
                Active
              </label>
            </div>

            {error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setForm(null)}
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isPending}
                className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
              >
                {isPending ? "Saving…" : "Save"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function Field({ label, className = "", children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-xs font-medium text-gray-600">{label}</span>
      {children}
    </label>
  );
}
