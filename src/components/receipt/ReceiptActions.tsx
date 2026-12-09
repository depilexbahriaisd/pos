"use client";

import { useEffect, useRef, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { retryFiscalSync } from "@/app/actions/checkout";
import { syncViaLocalSfd } from "@/lib/local-sfd";

interface Props {
  invoiceId: string;
  autoPrint: boolean;
  canRetrySync: boolean;
  retryLabel?: string;
  children?: React.ReactNode;
}

export default function ReceiptActions({
  invoiceId,
  autoPrint,
  canRetrySync,
  retryLabel = "Retry PRA/FBR sync",
  children,
}: Props) {
  const router = useRouter();
  const printed = useRef(false);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (autoPrint && !printed.current) {
      printed.current = true;
      // Let the logo/QR render before opening the print dialog.
      const t = window.setTimeout(() => window.print(), 400);
      return () => window.clearTimeout(t);
    }
  }, [autoPrint]);

  return (
    <div className="no-print mx-auto mb-4 flex w-full max-w-md flex-wrap justify-center gap-2">
      <button
        type="button"
        onClick={() => window.print()}
        className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark"
      >
        Print receipt
      </button>
      <Link href="/pos" className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-gray-50">
        New sale
      </Link>
      {canRetrySync && (
        <button
          type="button"
          disabled={isPending}
          onClick={() =>
            startTransition(async () => {
              await retryFiscalSync(invoiceId);
              await syncViaLocalSfd(invoiceId);
              router.refresh();
            })
          }
          className="rounded-lg border border-amber-400 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
        >
          {isPending ? "Syncing…" : retryLabel}
        </button>
      )}
      {children}
    </div>
  );
}
