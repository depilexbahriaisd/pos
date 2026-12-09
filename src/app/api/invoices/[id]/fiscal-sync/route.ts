import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { getSettings } from "@/lib/settings";
import { recordLocalSfdResult } from "@/lib/fiscal";
import type { LocalSfdReport } from "@/lib/fiscal-response";

export const dynamic = "force-dynamic";

/**
 * PATCH /api/invoices/[id]/fiscal-sync
 *
 * Called by the POS browser after it posted an invoice to the PRA Software
 * Fiscal Device on the reception PC (LOCAL_SFD_BRIDGE mode). Body:
 *   { kind: "SALE" | "CREDIT", httpStatus: number | null, responseText: string | null, error: string | null }
 * The server reads the fiscal invoice number, QR string and result out of the
 * raw SFD response and stores them with the response log.
 */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  let body: Partial<LocalSfdReport>;
  try {
    body = (await req.json()) as Partial<LocalSfdReport>;
  } catch {
    return NextResponse.json({ error: "Body must be JSON." }, { status: 400 });
  }
  if (body.kind !== "SALE" && body.kind !== "CREDIT") {
    return NextResponse.json({ error: 'kind must be "SALE" or "CREDIT".' }, { status: 400 });
  }
  const report: LocalSfdReport = {
    kind: body.kind,
    httpStatus: typeof body.httpStatus === "number" && Number.isInteger(body.httpStatus) ? body.httpStatus : null,
    responseText: typeof body.responseText === "string" ? body.responseText.slice(0, 20_000) : null,
    error: typeof body.error === "string" ? body.error : null,
  };

  try {
    const result = await recordLocalSfdResult(id, report, await getSettings());
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.httpStatus });
    revalidatePath("/invoices");
    revalidatePath(`/invoices/${id}`);
    revalidatePath("/reports");
    return NextResponse.json({ praStatus: result.status, praInvoiceNumber: result.fiscalNumber });
  } catch (err) {
    console.error("fiscal-sync failed", err);
    return NextResponse.json({ error: "Could not record the fiscal result." }, { status: 500 });
  }
}
