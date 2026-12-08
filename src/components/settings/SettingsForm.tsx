"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { FiscalEnvironment } from "@prisma/client";
import type { PublicSettings } from "@/lib/settings";
import { saveSettings, type SettingsInput } from "@/app/actions/settings";

const inputCls =
  "w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20";

type FormState = Omit<SettingsInput, "serviceTaxRate" | "goodsTaxRate"> & {
  serviceTaxRate: string;
  goodsTaxRate: string;
};

export default function SettingsForm({ initial }: { initial: PublicSettings }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [form, setForm] = useState<FormState>({
    branchName: initial.branchName,
    branchAddress: initial.branchAddress,
    jurisdiction: initial.jurisdiction,
    pnTnNumber: initial.pnTnNumber ?? "",
    ntnNumber: initial.ntnNumber ?? "",
    strnNumber: initial.strnNumber ?? "",
    praPosId: initial.praPosId ?? "",
    praApiToken: "",
    clearPraApiToken: false,
    praApiUrl: initial.praApiUrl,
    praEnvironment: initial.praEnvironment,
    fbrPosId: initial.fbrPosId ?? "",
    fbrApiToken: "",
    clearFbrApiToken: false,
    fbrEnvironment: initial.fbrEnvironment,
    serviceTaxRate: String(initial.serviceTaxRate),
    goodsTaxRate: String(initial.goodsTaxRate),
    taxInclusivePricing: initial.taxInclusivePricing,
  });

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    startTransition(async () => {
      const res = await saveSettings({
        ...form,
        serviceTaxRate: Number.parseFloat(form.serviceTaxRate),
        goodsTaxRate: Number.parseFloat(form.goodsTaxRate),
      });
      if (res.ok) {
        setMessage({ ok: true, text: "Settings saved." });
        setForm((f) => ({ ...f, praApiToken: "", fbrApiToken: "", clearPraApiToken: false, clearFbrApiToken: false }));
        router.refresh();
      } else {
        setMessage({ ok: false, text: res.error });
      }
    });
  }

  const text = (key: keyof FormState, label: string, opts: { placeholder?: string; className?: string } = {}) => (
    <label className={`block ${opts.className ?? ""}`}>
      <span className="mb-1 block text-xs font-medium text-gray-600">{label}</span>
      <input
        value={String(form[key])}
        onChange={(e) => set(key, e.target.value as never)}
        placeholder={opts.placeholder}
        className={inputCls}
      />
    </label>
  );

  const envSelect = (key: "praEnvironment" | "fbrEnvironment") => (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-gray-600">Environment</span>
      <select value={form[key]} onChange={(e) => set(key, e.target.value as FiscalEnvironment)} className={inputCls}>
        <option value="SANDBOX">Sandbox (testing)</option>
        <option value="PRODUCTION">Production (live)</option>
      </select>
    </label>
  );

  const tokenField = (
    key: "praApiToken" | "fbrApiToken",
    clearKey: "clearPraApiToken" | "clearFbrApiToken",
    saved: boolean,
  ) => (
    <label className="block sm:col-span-2">
      <span className="mb-1 block text-xs font-medium text-gray-600">
        API token {saved ? "— saved (leave blank to keep)" : "— not set"}
      </span>
      <input
        type="password"
        autoComplete="off"
        value={form[key]}
        onChange={(e) => set(key, e.target.value)}
        placeholder={saved ? "••••••••••••" : "Paste token"}
        className={inputCls}
      />
      {saved && (
        <span className="mt-1 flex items-center gap-1.5 text-xs text-gray-500">
          <input type="checkbox" checked={form[clearKey]} onChange={(e) => set(clearKey, e.target.checked)} />
          Remove saved token
        </span>
      )}
    </label>
  );

  return (
    <form onSubmit={submit} className="mx-auto max-w-3xl space-y-5">
      <h1 className="text-xl font-semibold">Tax &amp; Branch Settings</h1>

      <Section title="Branch">
        {text("branchName", "Branch name", { className: "sm:col-span-2" })}
        {text("branchAddress", "Address", { className: "sm:col-span-2" })}
        {text("jurisdiction", "Jurisdiction")}
      </Section>

      <Section title="Registration numbers">
        {text("pnTnNumber", "PNTN (Punjab NTN)")}
        {text("ntnNumber", "NTN (FBR)")}
        {text("strnNumber", "STRN (Sales tax reg. no.)")}
      </Section>

      <Section title="Tax rates">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-gray-600">PRA service tax % (services)</span>
          <input
            type="number"
            min={0}
            max={100}
            step="any"
            required
            value={form.serviceTaxRate}
            onChange={(e) => set("serviceTaxRate", e.target.value)}
            className={inputCls}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-gray-600">FBR GST % (retail goods)</span>
          <input
            type="number"
            min={0}
            max={100}
            step="any"
            required
            value={form.goodsTaxRate}
            onChange={(e) => set("goodsTaxRate", e.target.value)}
            className={inputCls}
          />
        </label>
        <label className="flex items-start gap-2 text-sm sm:col-span-2">
          <input
            type="checkbox"
            className="mt-1"
            checked={form.taxInclusivePricing}
            onChange={(e) => set("taxInclusivePricing", e.target.checked)}
          />
          <span>
            Catalog prices <b>include</b> tax
            <span className="block text-xs text-gray-500">
              Off (default): tax is added on top of listed prices. On: tax is extracted from the listed price.
            </span>
          </span>
        </label>
      </Section>

      <Section title="PRA e-IMS (Punjab — services)">
        {text("praPosId", "PRA POS ID", { placeholder: "Numeric POS ID" })}
        {envSelect("praEnvironment")}
        {text("praApiUrl", "PRA API URL", { className: "sm:col-span-2" })}
        {tokenField("praApiToken", "clearPraApiToken", initial.hasPraApiToken)}
      </Section>

      <Section title="FBR POS (federal — retail goods)">
        {text("fbrPosId", "FBR POS ID", { placeholder: "Numeric POS ID" })}
        {envSelect("fbrEnvironment")}
        {tokenField("fbrApiToken", "clearFbrApiToken", initial.hasFbrApiToken)}
      </Section>

      {message && (
        <p className={`rounded-md px-3 py-2 text-sm ${message.ok ? "bg-green-50 text-green-800" : "bg-red-50 text-red-700"}`}>
          {message.text}
        </p>
      )}

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={isPending}
          className="rounded-lg bg-brand px-5 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
        >
          {isPending ? "Saving…" : "Save settings"}
        </button>
      </div>
    </form>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="rounded-xl border border-gray-200 bg-white p-4">
      <legend className="px-1 text-sm font-semibold">{title}</legend>
      <div className="grid gap-3 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}
