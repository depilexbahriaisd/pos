/**
 * Shared, dependency-free fiscal helpers: PRA endpoints, the local SFD job shape
 * and the parsers for PRA and FBR responses. Safe to import from the browser.
 */

export type FiscalDocumentKind = "SALE" | "CREDIT";
export type FiscalResult = "SYNCED" | "FAILED";

/** PRA cloud endpoints as published in the PRA POS Component & eIMS user manual. */
export const PRA_CLOUD_URLS = {
  SANDBOX: "https://ims.pral.com.pk/ims/sandbox/api/Live/PostData",
  PRODUCTION: "https://ims.pral.com.pk/ims/production/api/Live/PostData",
} as const;

/** Default address of the PRA Software Fiscal Device on the PC it is installed on. */
export const PRA_SFD_DEFAULT_URL = "http://localhost:8524/api/IMSFiscal/GetInvoiceNumberByModel";

/** Applies to the PRA cloud API, the local SFD and FBR alike. */
export const FISCAL_TIMEOUT_MS = 8_000;

/** Work for the browser: post `payload` to the SFD at `url`, then report the answer back. */
export interface LocalSfdJob {
  url: string;
  kind: FiscalDocumentKind;
  payload: unknown;
}

/** What the browser reports to PATCH /api/invoices/[id]/fiscal-sync. */
export interface LocalSfdReport {
  kind: FiscalDocumentKind;
  httpStatus: number | null;
  responseText: string | null;
  /** Network error / timeout message when the SFD could not be reached. */
  error: string | null;
}

export interface ParsedFiscalResponse {
  status: FiscalResult;
  fiscalNumber: string | null;
  qrPayload: string | null;
}

const isOk = (httpStatus: number) => httpStatus >= 200 && httpStatus < 300;

/**
 * A browser on an https page may only call a plain-http address on the same
 * computer. Anything else must be https. Returns an error message, or null if fine.
 */
export function localSfdUrlProblem(value: string): string | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return "Local SFD URL is not a valid URL.";
  }
  if (url.protocol === "https:") return null;
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol === "http:" && loopback) return null;
  return "Local SFD URL must be http://localhost…, http://127.0.0.1… or an https:// address. Browsers block plain http to any other computer.";
}

/**
 * PRA PostData / SFD reply: { "InvoiceNumber": "...", "Code": "100", "Response": "...", "Errors": null }.
 * The number is read from the raw text because PRA sometimes sends it as a bare
 * 20-digit number, which JSON.parse would round.
 */
export function parsePraResponse(httpStatus: number, text: string): ParsedFiscalResponse {
  const number = /"InvoiceNumber"\s*:\s*"?([A-Za-z0-9][A-Za-z0-9\-/]*)"?/i.exec(text)?.[1] ?? null;
  const code = /"Code"\s*:\s*"?([A-Za-z0-9]+)"?/i.exec(text)?.[1] ?? null;
  const fiscalNumber = number && number.toLowerCase() !== "null" ? number : null;
  const ok = isOk(httpStatus) && code === "100" && fiscalNumber !== null;

  let qrPayload: string | null = null;
  if (ok) {
    try {
      const body = JSON.parse(text) as Record<string, unknown>;
      for (const [key, value] of Object.entries(body)) {
        if (/^qr/i.test(key) && typeof value === "string" && value.trim()) {
          qrPayload = value.trim().slice(0, 2000);
          break;
        }
      }
    } catch {
      /* not JSON — no QR field to read */
    }
  }
  return { status: ok ? "SYNCED" : "FAILED", fiscalNumber: ok ? fiscalNumber : null, qrPayload };
}

/**
 * FBR Digital Invoicing reply:
 * { "invoiceNumber": "…DI…", "dated": "…", "validationResponse": { "statusCode": "00", "status": "Valid", … } }
 */
export function parseFbrDiResponse(httpStatus: number, text: string): ParsedFiscalResponse {
  let body: { invoiceNumber?: unknown; validationResponse?: { statusCode?: unknown } } = {};
  try {
    body = JSON.parse(text) as typeof body;
  } catch {
    /* non-JSON response — treated as a failure */
  }
  const fiscalNumber = typeof body.invoiceNumber === "string" && body.invoiceNumber.trim() ? body.invoiceNumber.trim() : null;
  const ok = isOk(httpStatus) && String(body.validationResponse?.statusCode) === "00" && fiscalNumber !== null;
  return { status: ok ? "SYNCED" : "FAILED", fiscalNumber: ok ? fiscalNumber : null, qrPayload: null };
}
