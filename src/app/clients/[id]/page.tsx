import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { formatPKR } from "@/lib/pricing-tax";
import { PAYMENT_LABELS } from "@/lib/types";
import { formatDay, formatPkDateTime, pkDateString } from "@/lib/dates";
import ClientForm from "@/components/clients/ClientForm";

export const dynamic = "force-dynamic";

export default async function ClientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const client = await prisma.client.findUnique({
    where: { id },
    include: {
      invoices: {
        orderBy: { createdAt: "desc" },
        take: 100,
        include: { lineItems: { select: { itemName: true, quantity: true }, orderBy: { id: "asc" } } },
      },
    },
  });
  if (!client) notFound();

  const lastVisit = client.invoices.find((i) => i.status === "COMPLETED");

  return (
    <div className="space-y-4">
      <div>
        <Link href="/clients" className="text-sm text-brand-dark hover:underline">
          ← All clients
        </Link>
        <h1 className="mt-1 text-xl font-semibold">{client.name}</h1>
        <p className="font-mono text-sm text-gray-600">{client.phone}</p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Visits" value={String(client.totalVisits)} />
        <Stat label="Total spend" value={formatPKR(client.totalSpent)} />
        <Stat label="Average per visit" value={formatPKR(client.totalVisits ? client.totalSpent / client.totalVisits : 0)} />
        <Stat label="Last visit" value={lastVisit ? formatDay(pkDateString(lastVisit.createdAt)) : "—"} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <section className="h-fit rounded-lg border border-gray-200 bg-white p-4">
          <h2 className="mb-3 text-sm font-semibold">Details &amp; notes</h2>
          <ClientForm client={{ id: client.id, name: client.name, phone: client.phone, notes: client.notes }} />
          <p className="mt-3 text-xs text-gray-500">Client since {formatDay(pkDateString(client.createdAt))}.</p>
        </section>

        <section className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
          <h2 className="px-4 py-3 text-sm font-semibold">Past invoices</h2>
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs uppercase text-gray-500">
              <tr>
                <th className="px-3 py-2">Invoice</th>
                <th className="px-3 py-2">Date</th>
                <th className="px-3 py-2">Services</th>
                <th className="px-3 py-2">Payment</th>
                <th className="px-3 py-2 text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {client.invoices.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-3 py-8 text-center text-gray-400">
                    No invoices yet.
                  </td>
                </tr>
              )}
              {client.invoices.map((inv) => {
                const isVoided = inv.status === "VOIDED";
                const isTest = inv.status === "TEST";
                return (
                  <tr key={inv.id} className={`border-t border-gray-100 align-top ${isVoided || isTest ? "text-gray-400" : ""}`}>
                    <td className="whitespace-nowrap px-3 py-2 font-mono">
                      <Link href={`/invoices/${inv.id}`} className="text-brand-dark hover:underline">
                        {inv.invoiceNumber}
                      </Link>
                      {isVoided && (
                        <span className="ml-2 rounded bg-red-100 px-1.5 py-0.5 font-sans text-[11px] font-medium text-red-800">
                          VOIDED
                        </span>
                      )}
                      {isTest && (
                        <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 font-sans text-[11px] font-medium text-amber-800">
                          TEST
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">{formatPkDateTime(inv.createdAt)}</td>
                    <td className="px-3 py-2">
                      {inv.lineItems.map((l) => (l.quantity > 1 ? `${l.itemName} ×${l.quantity}` : l.itemName)).join(", ")}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">{PAYMENT_LABELS[inv.paymentMethod]}</td>
                    <td className={`whitespace-nowrap px-3 py-2 text-right font-semibold ${isVoided || isTest ? "line-through" : ""}`}>
                      {formatPKR(inv.grandTotal)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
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
