import Link from "next/link";
import type { SyncStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { formatPKR } from "@/lib/pricing-tax";
import { PAYMENT_LABELS } from "@/lib/types";

export const dynamic = "force-dynamic";

const STATUS_STYLE: Record<SyncStatus, string> = {
  SYNCED: "bg-green-100 text-green-800",
  PENDING: "bg-amber-100 text-amber-800",
  FAILED: "bg-red-100 text-red-800",
  NOT_APPLICABLE: "bg-gray-100 text-gray-500",
};

function Status({ status }: { status: SyncStatus }) {
  return (
    <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${STATUS_STYLE[status]}`}>
      {status === "NOT_APPLICABLE" ? "N/A" : status}
    </span>
  );
}

export default async function InvoicesPage() {
  const invoices = await prisma.invoice.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { client: { select: { name: true } } },
  });

  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" });
  const todays = invoices.filter((i) => i.createdAt.toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" }) === today);
  const sum = (f: (i: (typeof invoices)[number]) => number) => todays.reduce((a, i) => a + f(i), 0);

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Invoices</h1>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Today's sales" value={formatPKR(sum((i) => i.grandTotal))} />
        <Stat label="Today's invoices" value={String(todays.length)} />
        <Stat label="PRA service tax today" value={formatPKR(sum((i) => i.praServiceTaxAmount))} />
        <Stat label="FBR GST today" value={formatPKR(sum((i) => i.fbrGoodsTaxAmount))} />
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
              <th className="px-3 py-2">PRA</th>
              <th className="px-3 py-2">FBR</th>
            </tr>
          </thead>
          <tbody>
            {invoices.length === 0 && (
              <tr>
                <td colSpan={8} className="px-3 py-8 text-center text-gray-400">
                  No invoices yet.
                </td>
              </tr>
            )}
            {invoices.map((inv) => (
              <tr key={inv.id} className="border-t border-gray-100 hover:bg-gray-50">
                <td className="px-3 py-2 font-mono">
                  <Link href={`/invoices/${inv.id}`} className="text-brand-dark hover:underline">
                    {inv.invoiceNumber}
                  </Link>
                </td>
                <td className="whitespace-nowrap px-3 py-2">
                  {inv.createdAt.toLocaleString("en-GB", { timeZone: "Asia/Karachi", dateStyle: "short", timeStyle: "short" })}
                </td>
                <td className="px-3 py-2">{inv.client?.name ?? "Walk-in"}</td>
                <td className="px-3 py-2">{PAYMENT_LABELS[inv.paymentMethod]}</td>
                <td className="px-3 py-2 text-right">{formatPKR(inv.totalTaxAmount)}</td>
                <td className="px-3 py-2 text-right font-semibold">{formatPKR(inv.grandTotal)}</td>
                <td className="px-3 py-2">
                  <Status status={inv.praStatus} />
                </td>
                <td className="px-3 py-2">
                  <Status status={inv.fbrStatus} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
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
