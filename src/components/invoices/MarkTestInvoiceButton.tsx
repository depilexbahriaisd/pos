"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { markInvoiceAsTest } from "@/app/actions/invoices";

interface Props {
  invoiceId: string;
  invoiceNumber: string;
  totalLabel: string;
  /** "link" for table rows, "button" for the receipt page. */
  variant?: "link" | "button";
}

/** Marks an unreported sale as a test / demo invoice. */
export default function MarkTestInvoiceButton({ invoiceId, invoiceNumber, totalLabel, variant = "button" }: Props) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function confirm() {
    setError(null);
    startTransition(async () => {
      const result = await markInvoiceAsTest(invoiceId);
      if (result.ok) {
        dialogRef.current?.close();
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError(null);
          dialogRef.current?.showModal();
        }}
        className={
          variant === "link"
            ? "whitespace-nowrap text-xs font-medium text-amber-700 hover:underline"
            : "rounded-lg border border-amber-300 bg-white px-4 py-2 text-sm font-semibold text-amber-800 hover:bg-amber-50"
        }
      >
        Mark as test
      </button>

      <dialog
        ref={dialogRef}
        className="m-auto w-[min(92vw,28rem)] rounded-xl border border-gray-200 p-0 text-left text-gray-800 shadow-xl backdrop:bg-black/40"
        aria-labelledby={`test-title-${invoiceId}`}
      >
        <div className="space-y-3 p-5">
          <h2 id={`test-title-${invoiceId}`} className="text-base font-semibold">
            Mark {invoiceNumber} as a test invoice?
          </h2>
          <p className="text-sm text-gray-600">
            Use this for demo or practice sales only. The {totalLabel} invoice stays on record but is never sent to PRA or
            FBR, and is removed from sales, tax, cash and client totals. This cannot be undone.
          </p>
          {error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={isPending}
              onClick={() => dialogRef.current?.close()}
              className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-gray-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={confirm}
              className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isPending ? "Saving…" : "Mark as test"}
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
