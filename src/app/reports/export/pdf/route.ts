import type { NextRequest } from "next/server";
import { resolveRange } from "@/lib/dates";
import { buildSalesReportPdf } from "@/lib/report-pdf";
import { getFiscalSyncSummary, getItemizedLines, getSalesReport, getVoidedInvoices } from "@/lib/reports";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** The logo is served without auth (see middleware); a report without it is fine. */
async function loadLogo(origin: string): Promise<Uint8Array | null> {
  try {
    const res = await fetch(`${origin}/logo.png`, { cache: "force-cache", signal: AbortSignal.timeout(3000) });
    return res.ok ? new Uint8Array(await res.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const range = resolveRange({
    period: sp.get("period") ?? undefined,
    date: sp.get("date") ?? undefined,
    from: sp.get("from") ?? undefined,
    to: sp.get("to") ?? undefined,
  });

  const [report, sync, lines, voided, settings, logo] = await Promise.all([
    getSalesReport(range),
    getFiscalSyncSummary(range),
    getItemizedLines(range),
    getVoidedInvoices(range),
    getSettings(),
    loadLogo(req.nextUrl.origin),
  ]);

  const pdf = buildSalesReportPdf({ range, report, sync, lines, voided, settings, logo });
  const period = range.from === range.to ? range.from : `${range.from}_to_${range.to}`;
  return new Response(pdf, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="depilex-sales-report-${period}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
