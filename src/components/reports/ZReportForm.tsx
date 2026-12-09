"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { formatPKR, roundPKR } from "@/lib/pricing-tax";
import { saveCashClosing } from "@/app/actions/reports";

export interface ClosingRecord {
  openingCash: number;
  cashSales: number;
  cardAndDigitalSales: number;
  actualCashCounted: number;
  variance: number;
  notes: string | null;
  closedAtLabel: string;
}

interface Props {
  /** Pakistan business day "YYYY-MM-DD". */
  date: string;
  dateLabel: string;
  cashSales: number;
  cardAndDigitalSales: number;
  closing: ClosingRecord | null;
}

const inputCls =
  "w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20";

function VarianceBadge({ variance }: { variance: number }) {
  if (Math.abs(variance) < 0.005) {
    return <span className="rounded bg-green-100 px-2 py-0.5 text-sm font-semibold text-green-800">✓ Balanced</span>;
  }
  return variance > 0 ? (
    <span className="rounded bg-amber-100 px-2 py-0.5 text-sm font-semibold text-amber-800">▲ Over by {formatPKR(variance)}</span>
  ) : (
    <span className="rounded bg-red-100 px-2 py-0.5 text-sm font-semibold text-red-800">▼ Short by {formatPKR(-variance)}</span>
  );
}

function Row({ label, value, strong = false }: { label: string; value: React.ReactNode; strong?: boolean }) {
  return (
    <div className={`flex items-center justify-between gap-3 py-1 ${strong ? "font-semibold" : ""}`}>
      <dt className="text-gray-600">{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

export default function ZReportForm({ date, dateLabel, cashSales, cardAndDigitalSales, closing }: Props) {
  const router = useRouter();
  const [opening, setOpening] = useState("");
  const [counted, setCounted] = useState("");
  const [notes, setNotes] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  if (closing) {
    const changed =
      Math.abs(closing.cashSales - cashSales) > 0.005 || Math.abs(closing.cardAndDigitalSales - cardAndDigitalSales) > 0.005;
    return (
      <div>
        <p className="mb-3 text-sm text-gray-600">
          <span className="mr-2 rounded bg-gray-800 px-2 py-0.5 text-xs font-semibold text-white">Closed &amp; locked</span>
          {dateLabel} was closed on {closing.closedAtLabel}. This record cannot be edited.
        </p>
        <dl className="max-w-md text-sm">
          <Row label="Opening float" value={formatPKR(closing.openingCash)} />
          <Row label="Cash sales" value={formatPKR(closing.cashSales)} />
          <Row label="Expected cash in drawer" value={formatPKR(closing.openingCash + closing.cashSales)} strong />
          <Row label="Actual cash counted" value={formatPKR(closing.actualCashCounted)} strong />
          <Row label="Over / short" value={<VarianceBadge variance={closing.variance} />} />
          <Row label="Card & digital sales (not in drawer)" value={formatPKR(closing.cardAndDigitalSales)} />
        </dl>
        {closing.notes && <p className="mt-2 max-w-md whitespace-pre-wrap text-sm text-gray-600">Notes: {closing.notes}</p>}
        {changed && (
          <p className="mt-3 max-w-xl rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
            Sales for this day changed after closing (an invoice was added or voided). Cash sales are now{" "}
            {formatPKR(cashSales)} and card &amp; digital sales {formatPKR(cardAndDigitalSales)}.
          </p>
        )}
      </div>
    );
  }

  const num = (s: string) => {
    const n = Number.parseFloat(s);
    return Number.isFinite(n) && n >= 0 ? n : null;
  };
  const openingCash = num(opening);
  const actual = num(counted);
  const expected = roundPKR((openingCash ?? 0) + cashSales);
  const variance = openingCash !== null && actual !== null ? roundPKR(actual - expected) : null;

  function submit() {
    if (openingCash === null || actual === null) return;
    setError(null);
    startTransition(async () => {
      const result = await saveCashClosing({ businessDate: date, openingCash, actualCashCounted: actual, notes });
      setConfirming(false);
      if (result.ok) router.refresh();
      else setError(result.error);
    });
  }

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <div className="space-y-3">
        <div>
          <label htmlFor="z-opening" className="mb-1 block text-xs font-medium text-gray-600">
            Opening float (Rs.)
          </label>
          <input
            id="z-opening"
            type="number"
            min={0}
            step="any"
            inputMode="decimal"
            value={opening}
            onChange={(e) => {
              setOpening(e.target.value);
              setConfirming(false);
            }}
            placeholder="Cash in the drawer at the start of the day"
            className={inputCls}
          />
        </div>
        <div>
          <label htmlFor="z-counted" className="mb-1 block text-xs font-medium text-gray-600">
            Actual cash counted (Rs.)
          </label>
          <input
            id="z-counted"
            type="number"
            min={0}
            step="any"
            inputMode="decimal"
            value={counted}
            onChange={(e) => {
              setCounted(e.target.value);
              setConfirming(false);
            }}
            placeholder="Cash in the drawer now"
            className={inputCls}
          />
        </div>
        <div>
          <label htmlFor="z-notes" className="mb-1 block text-xs font-medium text-gray-600">
            Notes (optional)
          </label>
          <textarea
            id="z-notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. Rs. 500 paid out for supplies"
            className={inputCls}
          />
        </div>
      </div>

      <div>
        <dl className="text-sm">
          <Row label="Opening float" value={openingCash === null ? "—" : formatPKR(openingCash)} />
          <Row label="Cash sales" value={formatPKR(cashSales)} />
          <Row label="Expected cash in drawer" value={formatPKR(expected)} strong />
          <Row label="Actual cash counted" value={actual === null ? "—" : formatPKR(actual)} strong />
          <Row label="Over / short" value={variance === null ? "—" : <VarianceBadge variance={variance} />} />
          <Row label="Card & digital sales (not in drawer)" value={formatPKR(cardAndDigitalSales)} />
        </dl>

        {error && <p className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {!confirming ? (
            <button
              type="button"
              disabled={variance === null || isPending}
              onClick={() => setConfirming(true)}
              className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-50"
            >
              Close day &amp; save Z-Report
            </button>
          ) : (
            <>
              <span className="text-sm text-gray-700">Closing is permanent and cannot be edited.</span>
              <button
                type="button"
                disabled={isPending}
                onClick={submit}
                className="rounded-lg bg-gray-900 px-4 py-2 text-sm font-semibold text-white hover:bg-black disabled:opacity-50"
              >
                {isPending ? "Saving…" : "Confirm & lock"}
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={() => setConfirming(false)}
                className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-gray-50"
              >
                Cancel
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
