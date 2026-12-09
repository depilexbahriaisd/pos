import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { formatPKR } from "@/lib/pricing-tax";
import { formatPkDateTime } from "@/lib/dates";
import ClientForm from "@/components/clients/ClientForm";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 200;

export default async function ClientsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = ((await searchParams).q ?? "").trim().slice(0, 60);
  const digits = q.replace(/\D/g, "");

  let where: Prisma.ClientWhereInput = {};
  if (q) {
    const or: Prisma.ClientWhereInput[] = [
      { name: { contains: q, mode: "insensitive" } },
      { notes: { contains: q, mode: "insensitive" } },
    ];
    if (digits.length >= 3) {
      or.push({ phone: { contains: digits } });
      if (digits.length > 4) or.push({ phone: { contains: `${digits.slice(0, 4)}-${digits.slice(4)}` } });
    }
    where = { OR: or };
  }

  const [clients, matching, total] = await Promise.all([
    prisma.client.findMany({
      where,
      orderBy: [{ totalSpent: "desc" }, { name: "asc" }],
      take: PAGE_SIZE,
      include: {
        invoices: { where: { status: "COMPLETED" }, orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true } },
      },
    }),
    prisma.client.count({ where }),
    prisma.client.count(),
  ]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Clients</h1>
          <p className="text-sm text-gray-500">{total.toLocaleString("en-PK")} clients on file</p>
        </div>
        <form method="get" className="flex w-full gap-2 sm:w-auto">
          <input
            type="search"
            name="q"
            defaultValue={q}
            placeholder="Search name, phone or notes…"
            aria-label="Search clients"
            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/30 sm:w-72"
          />
          <button type="submit" className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-gray-50">
            Search
          </button>
        </form>
      </div>

      <details className="rounded-lg border border-gray-200 bg-white">
        <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-brand-dark">+ Add a client</summary>
        <div className="border-t border-gray-200 p-4">
          <ClientForm redirectOnCreate />
        </div>
      </details>

      <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-xs uppercase text-gray-500">
            <tr>
              <th className="px-3 py-2">Client</th>
              <th className="px-3 py-2">Phone</th>
              <th className="px-3 py-2 text-right">Visits</th>
              <th className="px-3 py-2 text-right">Total spend</th>
              <th className="px-3 py-2">Last visit</th>
              <th className="px-3 py-2">Formula / allergy notes</th>
            </tr>
          </thead>
          <tbody>
            {clients.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-8 text-center text-gray-400">
                  {q ? `No clients match “${q}”.` : "No clients yet. They are added automatically when a phone number is entered at checkout."}
                </td>
              </tr>
            )}
            {clients.map((c) => (
              <tr key={c.id} className="border-t border-gray-100 hover:bg-gray-50">
                <td className="px-3 py-2 font-medium">
                  <Link href={`/clients/${c.id}`} className="text-brand-dark hover:underline">
                    {c.name}
                  </Link>
                </td>
                <td className="whitespace-nowrap px-3 py-2 font-mono text-xs">{c.phone}</td>
                <td className="px-3 py-2 text-right">{c.totalVisits}</td>
                <td className="px-3 py-2 text-right font-semibold">{formatPKR(c.totalSpent)}</td>
                <td className="whitespace-nowrap px-3 py-2 text-gray-600">
                  {c.invoices[0] ? formatPkDateTime(c.invoices[0].createdAt) : "—"}
                </td>
                <td className="max-w-xs truncate px-3 py-2 text-gray-600" title={c.notes ?? undefined}>
                  {c.notes ?? "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {matching > clients.length && (
        <p className="text-xs text-gray-500">
          Showing the top {clients.length} of {matching.toLocaleString("en-PK")} by spend. Search to narrow the list.
        </p>
      )}
    </div>
  );
}
