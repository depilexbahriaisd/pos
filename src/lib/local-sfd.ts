import { getLocalSfdJob } from "@/app/actions/checkout";
import { FISCAL_TIMEOUT_MS, type LocalSfdReport } from "./fiscal-response";

/**
 * Browser side of LOCAL_SFD_BRIDGE: post the invoice to the PRA Software Fiscal
 * Device on this computer, then tell the server what it answered.
 *
 * Never throws. If the SFD is switched off or unreachable the invoice is marked
 * FAILED and can be retried from the receipt page — checkout is never blocked.
 * Does nothing when the invoice has no PRA document waiting for the local SFD.
 */
export async function syncViaLocalSfd(invoiceId: string): Promise<void> {
  try {
    const job = await getLocalSfdJob(invoiceId);
    if (!job) return;

    const report: LocalSfdReport = { kind: job.kind, httpStatus: null, responseText: null, error: null };
    try {
      const res = await fetch(job.url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(job.payload),
        signal: AbortSignal.timeout(FISCAL_TIMEOUT_MS),
      });
      report.httpStatus = res.status;
      report.responseText = await res.text();
    } catch (err) {
      report.error = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    }

    await fetch(`/api/invoices/${encodeURIComponent(invoiceId)}/fiscal-sync`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(report),
    });
  } catch (err) {
    // The invoice is already saved; it stays "Pending PRA Sync" and can be retried.
    console.error("Local SFD sync failed", err);
  }
}
