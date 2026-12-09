# Depilex POS — Bahria Town Phase 7, Rawalpindi

Point of sale for **Depilex Salon & Beauty Clinic**: services & price catalog, cart with
price/discount overrides, **PRA 5% service tax** + **FBR 18% retail GST**, and 80mm thermal receipts.

**Stack:** Next.js 15 (App Router) · TypeScript · Tailwind CSS 4 · Prisma 6 · Supabase PostgreSQL · Vercel

## Pages

| Route | Purpose |
| --- | --- |
| `/pos` | Checkout: category tabs, search, cart (qty ±, price override for flexible items, stylist, line & bill discounts), PRA/FBR tax summary, quick client lookup by phone or name |
| `/appointments` | Daily schedule board by stylist: book, edit, cancel, and **Send to POS Cart** (pre-loads services, stylist and client) |
| `/clients` | Client directory: search, visits, total spend, past invoices, formula / allergy notes |
| `/invoices` | Invoice list, today's totals, PRA/FBR sync status, **Void / Issue Credit Note** |
| `/invoices/[id]` | 80mm thermal receipt with QR codes, print, retry fiscal sync, void |
| `/reports` | Sales & tax reports (daily / weekly / monthly / yearly / custom): KPIs, PRA filing reconciliation, payment, category and staff commission breakdowns, Z-Report, CSV export |
| `/staff` | Add, edit, deactivate stylists and beauticians; commission percentages |
| `/services` | Catalog & Tax Manager: add/edit services and retail goods, prices, tax overrides, active toggle |
| `/settings` | PNTN / NTN / STRN, PRA e-IMS (cloud API or local SFD) & FBR credentials, tax rates, tax-inclusive pricing |

## Setup

1. **Supabase**: create a project, then copy the connection strings from *Project Settings → Database*.
2. `cp .env.example .env` and fill in `POSTGRES_PRISMA_URL` (pooler, port 6543, `?pgbouncer=true`) and `POSTGRES_URL_NON_POOLING` (port 5432).
3. Install, create tables, seed the catalog:
   ```bash
   npm install
   npx prisma db push     # creates the tables in Supabase
   npm run db:seed        # 73 services, 5 sample retail products, 6 placeholder staff (new database only)
   npm run dev            # http://localhost:3000
   ```
4. **Vercel**: the Supabase integration provides `POSTGRES_PRISMA_URL` / `POSTGRES_URL_NON_POOLING`.
   Each Vercel deploy runs `vercel-build`: `prisma db push` (creates/updates tables; refuses data-losing changes)
   then the seed (adds missing items only; never overwrites prices edited in `/services`).
   Optionally set `POS_USERNAME` / `POS_PASSWORD` to enable a login prompt.

## Tax engine (`src/lib/pricing-tax.ts`)

- Calculations run in integer paisa, so line figures always add up exactly to the totals.
- `SERVICE` → PRA at `serviceTaxRate` (5%); `RETAIL_PRODUCT` → FBR at `goodsTaxRate` (18%). The same rate applies for every payment method.
- Line discount (PKR) first, then bill discount (PKR or %), split across lines in proportion to their value (largest-remainder rounding).
- Tax-exclusive (default) adds tax on top. Tax-inclusive extracts tax from the price.
- The server recalculates every invoice. Fixed-price items always use the catalog price, and only `isPriceFlexible` items accept a price override.

Run the self-check: `npm run test:pricing`.

## PRA / FBR reporting

Service lines go to **PRA**; retail product lines go to **FBR**. Without credentials an invoice is saved as `PENDING`.
A failed or pending invoice never blocks checkout or printing — the receipt shows "Pending PRA Sync" and the invoice can
be re-sent from its receipt page. `/reports` shows how many invoices in the period are synced, pending or failed.

### PRA — two submission modes (`/settings` → PRA e-IMS)

The payload is the invoice model from the PRA *POS Component & eIMS user manual* (`POSID`, `USIN`, totals, `Items[]`);
PRA answers `{ "InvoiceNumber": "…", "Code": "100", … }`.

| Mode | Who calls PRA | Needs |
|---|---|---|
| `CLOUD_API` (default) | The server posts to the PRA API URL with `Authorization: Bearer <token>` and a `POSID` header, 8-second timeout | PRA POS ID, token. Sandbox: `https://ims.pral.com.pk/ims/sandbox/api/Live/PostData`; production: `…/ims/production/api/Live/PostData`. **PRA only accepts production calls from a whitelisted IP**, and Vercel has no fixed outbound IP unless the project is given static outbound IPs |
| `LOCAL_SFD_BRIDGE` | The browser on the reception PC posts to the PRA Software Fiscal Device (`praLocalSfdUrl`), then sends the answer to `PATCH /api/invoices/[id]/fiscal-sync`, which stores the fiscal number, QR string, status and raw response | PRA POS ID, Local SFD URL. The token lives in the SFD installer, not in this app |

#### Reception PC setup for `LOCAL_SFD_BRIDGE`

1. Install the PRA Software Fiscal Device ("POS Component") from <https://e.pra.punjab.gov.pk> → eIMS. Choose Sandbox or
   Production and enter the matching POS ID and token. Leave it running; set it to start with Windows.
2. In `/settings` choose **Local SFD**, enter the same PRA POS ID, and set the Local SFD URL to
   `http://localhost:8524/api/IMSFiscal/GetInvoiceNumberByModel` (the SFD's default).
3. Do checkout in Chrome or Edge **on that PC**. If the browser asks to allow access to devices / apps on this computer or
   the local network, choose Allow.
4. Make one test sale. The receipt should show a PRA fiscal number and QR code.
5. If the receipt page reports `Local SFD unreachable … Failed to fetch` while the SFD is running, the SFD is refusing
   browser (cross-origin) requests. Install Node.js 18+ and run the bridge on the same PC:
   `node tools/pra-sfd-bridge.mjs --origin https://<your POS address>`, then set the Local SFD URL to
   `http://localhost:8525/`. Keep the bridge running (e.g. a Startup-folder shortcut).

A sale made on another device (a phone, another PC) cannot reach the SFD: it is saved as failed and must be retried from
the reception PC. The Local SFD URL must be `http://localhost…` / `http://127.0.0.1…` or an `https://` address — browsers
block plain http to any other computer.

### Credit notes

A voided invoice that PRA had accepted is followed by a credit invoice: the same model with `InvoiceType: 3`, the credit
note number (`CN-<invoice number>`) as `USIN` and the original invoice number as `RefUSIN`, sent through whichever mode
is selected. A failed credit note can be re-sent from the receipt page.

### FBR — retail goods

Retail lines only are posted to FBR Digital Invoicing (`…/di_data/v1/di/postinvoicedata_sb` in Sandbox,
`…/postinvoicedata` in Production) once the FBR token and the NTN are set. The payload is built in `src/lib/fiscal.ts`
(`buildFbrPayload`): unregistered buyer, province Punjab, sale type "Goods at standard rate (default)", sandbox scenario
`SN026`. **Check these values, each product's HS code and unit of measure in the FBR sandbox before going live.**
Digital Invoicing has no credit note document, so a voided sale that FBR had accepted must be adjusted in the FBR portal.

## Reports (`/reports`)

- Every figure counts **completed** invoices only. Voided invoices are listed separately and never add to revenue or tax.
- Periods use Pakistan business days (00:00–24:00 Asia/Karachi). Weeks run Monday–Sunday.
- **Gross Sales** is list value before discounts; **Net Revenue** is after discounts and before tax; **Total Collected** is net revenue plus tax.
- **PRA reconciliation** splits PRA service tax into tax on `CASH` invoices (payable by the 15th of the next month) and tax on
  card / JazzCash / EasyPaisa / bank transfer invoices (shown as bank-withheld). Confirm this treatment with your tax adviser before filing.
- **Staff commission** = net revenue of the lines assigned to a stylist × the rate currently set in `/staff`.
- **Z-Report**: one closing per business day, locked once saved. Variance = cash counted − (opening float + cash sales).

Sample retail products in `prisma/seed.ts` are placeholders; replace them in `/services`. Placeholder staff are created only
on a new database; manage the real team in `/staff`.
