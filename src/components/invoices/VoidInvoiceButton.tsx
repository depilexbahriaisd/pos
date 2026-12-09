"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { voidInvoice } from "@/app/actions/invoices";
import { syncViaLocalSfd } from "@/lib/local-sfd";

interface Props {
  invoiceId: string;
  invoiceNumber: string;
  totalLabel: string;
  /** True when the bill was already reported to PRA (a credit note will be sent). */
  wasSynced: boolean;
  /** True when retail items on the bill were already reported to FBR. */
  fbrSynced?: boolean;
  /** "link" for table rows, "button" for the receipt page. */
  variant?: "link" | "button";
}

export default function VoidInvoiceButton({
  invoiceId,
  invoiceNumber,
  totalLabel,
  wasSynced,
  fbrSynced = false,
  variant = "button",
}: Props) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function open() {
    setReason("");
    setError(null);
    dialogRef.current?.showModal();
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await voidInvoice(invoiceId, reason);
      if (result.ok) {
        await syncViaLocalSfd(invoiceId); // credit note through the local SFD, when that mode is on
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
        onClick={open}
        className={
          variant === "link"
            ? "whitespace-nowrap text-xs font-medium text-red-700 hover:underline"
            : "rounded-lg border border-red-300 bg-white px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50"
        }
      >
        Void / Issue Credit Note
      </button>

      <dialog
        ref={dialogRef}
        className="m-auto w-[min(92vw,28rem)] rounded-xl border border-gray-200 p-0 text-left text-gray-800 shadow-xl backdrop:bg-black/40"
        aria-labelledby={`void-title-${invoiceId}`}
      >
        <form onSubmit={submit} className="space-y-3 p-5">
          <h2 id={`void-title-${invoiceId}`} className="text-base font-semibold">
            Void invoice {invoiceNumber}?
          </h2>
          <p className="text-sm text-gray-600">
            This cancels the {totalLabel} sale and issues a credit note. The invoice stays on record but is removed from all
            revenue and tax totals. {wasSynced ? "A credit note will be sent to PRA. " : ""}
            {fbrSynced ? "FBR Digital Invoicing has no credit note, so the retail items must also be adjusted in the FBR portal. " : ""}
            This cannot be undone.
          </p>
          <div>
            <label htmlFor={`void-reason-${invoiceId}`} className="mb-1 block text-xs font-medium text-gray-600">
              Reason (required)
            </label>
            <textarea
              id={`void-reason-${invoiceId}`}
              rows={3}
              required
              minLength={3}
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Wrong service billed, client refunded in cash"
              className="w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
            />
          </div>
          {error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={isPending}
              onClick={() => dialogRef.current?.close()}
              className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-gray-50"
            >
              Keep invoice
            </button>
            <button
              type="submit"
              disabled={isPending || reason.trim().length < 3}
              className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isPending ? "Voiding…" : "Void invoice"}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
