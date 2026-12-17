import Link from "next/link";
import type { SyncStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { formatPKR } from "@/lib/pricing-tax";
import { PAYMENT_LABELS } from "@/lib/types";
import { addDays, formatPkDateTime, pkDateString, pkDayStart } from "@/lib/dates";
import VoidInvoiceButton from "@/components/invoices/VoidInvoiceButton";
import MarkTestInvoiceButton from "@/components/invoices/MarkTestInvoiceButton";

export const dynamic = "force-dynamic";

const STATUS_STYLE: Record<SyncStatus, string> = {
  SYNCED: "bg-green-100 text-green-800",
  PENDING: "bg-amber-100 text-amber-800",
  FAILED: "bg-red-100 text-red-800",
  NOT_APPLICABLE: "bg-gray-100 text-gray-500",
};

function Status({ status, prefix = "" }: { status: SyncStatus; prefix?: string }) {
  return (
    <span className={`whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-medium ${STATUS_STYLE[status]}`}>
      {prefix}
      {status === "NOT_APPLICABLE" ? "N/A" : status}
    </span>
  );
}

export default async function InvoicesPage() {
  const today = pkDateString();
  const [invoices, todayTotals] = await Promise.all([
    prisma.invoice.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
      include: { client: { select: { name: true } } },
    }),
    // Active revenue only — voided invoices are excluded.
    prisma.invoice.aggregate({
      where: { status: "COMPLETED", createdAt: { gte: pkDayStart(today), lt: pkDayStart(addDays(today, 1)) } },
      _count: { _all: true },
      _sum: { grandTotal: true, praServiceTaxAmount: true, fbrGoodsTaxAmount: true },
    }),
  ]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">Invoices</h1>
        <Link href="/reports" className="text-sm font-medium text-brand-dark hover:underline">
          Sales &amp; tax reports →
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Today's sales" value={formatPKR(todayTotals._sum.grandTotal ?? 0)} />
        <Stat label="Today's invoices" value={String(todayTotals._count._all)} />
        <Stat label="PRA service tax today" value={formatPKR(todayTotals._sum.praServiceTaxAmount ?? 0)} />
        <Stat label="FBR GST today" value={formatPKR(todayTotals._sum.fbrGoodsTaxAmount ?? 0)} />
      </div>

      <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-xs uppercase text-gray-500">
            <tr>
              <th className="px-3 py-2">Invoice</th>
              <th className="px-3 py-2">Date</th>
              <th className="px-3 py-2">Client</th>
              <th className="px-3 py-2">Payment</th>
              <th className="px-3 py-2 text-right">Tax</th>
              <th className="px-3 py-2 text-right">Total</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">PRA</th>
              <th className="px-3 py-2">FBR</th>
              <th className="px-3 py-2">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {invoices.length === 0 && (
              <tr>
                <td colSpan={10} className="px-3 py-8 text-center text-gray-400">
                  No invoices yet.
                </td>
              </tr>
            )}
            {invoices.map((inv) => {
              const isVoided = inv.status === "VOIDED";
              const isTest = inv.status === "TEST";
              const struck = isVoided || isTest;
              return (
                <tr key={inv.id} className={`border-t border-gray-100 hover:bg-gray-50 ${struck ? "text-gray-400" : ""}`}>
                  <td className="px-3 py-2 font-mono">
                    <Link href={`/invoices/${inv.id}`} className="text-brand-dark hover:underline">
                      {inv.invoiceNumber}
                    </Link>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2">{formatPkDateTime(inv.createdAt)}</td>
                  <td className="px-3 py-2">{inv.client?.name ?? "Walk-in"}</td>
                  <td className="px-3 py-2">{PAYMENT_LABELS[inv.paymentMethod]}</td>
                  <td className={`px-3 py-2 text-right ${struck ? "line-through" : ""}`}>{formatPKR(inv.totalTaxAmount)}</td>
                  <td className={`px-3 py-2 text-right font-semibold ${struck ? "line-through" : ""}`}>
                    {formatPKR(inv.grandTotal)}
                  </td>
                  <td className="px-3 py-2">
                    {isVoided ? (
                      <span title={inv.voidReason ?? undefined}>
                        <span className="rounded bg-red-100 px-1.5 py-0.5 text-[11px] font-medium text-red-800">VOIDED</span>
                        <span className="mt-0.5 block font-mono text-[11px] text-gray-500">{inv.creditNoteNumber}</span>
                      </span>
                    ) : isTest ? (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-800">TEST</span>
                    ) : (
                      <span className="rounded bg-green-100 px-1.5 py-0.5 text-[11px] font-medium text-green-800">COMPLETED</span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    {isVoided && inv.praCreditStatus !== "NOT_APPLICABLE" ? (
                      <Status status={inv.praCreditStatus} prefix="CN " />
                    ) : (
                      <Status status={inv.praStatus} />
                    )}
                  </td>
                  <td className="px-3 py-2">
                    {isVoided && inv.fbrCreditStatus !== "NOT_APPLICABLE" ? (
                      <Status status={inv.fbrCreditStatus} prefix="CN " />
                    ) : (
                      <Status status={inv.fbrStatus} />
                    )}
                  </td>
                  <td className="px-3 py-2 text-right">
                    {inv.status === "COMPLETED" && (
                      <div className="flex flex-col items-end gap-1">
                        <VoidInvoiceButton
                          variant="link"
                          invoiceId={inv.id}
                          invoiceNumber={inv.invoiceNumber}
                          totalLabel={formatPKR(inv.grandTotal)}
                          wasSynced={inv.praStatus === "SYNCED"}
                          fbrSynced={inv.fbrStatus === "SYNCED"}
                        />
                        {inv.praStatus !== "SYNCED" && inv.fbrStatus !== "SYNCED" && (
                          <MarkTestInvoiceButton
                            variant="link"
                            invoiceId={inv.id}
                            invoiceNumber={inv.invoiceNumber}
                            totalLabel={formatPKR(inv.grandTotal)}
                          />
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-gray-500">Showing the latest 100 invoices. “CN” = credit note status for a voided invoice. TEST = demo sale, never reported and left out of all totals.</p>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-3">
      <p className="text-xs text-gray-500">{label}</p>
      <p className="mt-1 text-lg font-semibold">{value}</p>
    </div>
  );
}
