# Depilex POS — Bahria Town Phase 7, Rawalpindi

Point of sale for **Depilex Salon & Beauty Clinic**: services & price catalog, cart with
price/discount overrides, **PRA 5% service tax** + **FBR 18% retail GST**, and 80mm thermal receipts.

**Stack:** Next.js 15 (App Router) · TypeScript · Tailwind CSS 4 · Prisma 6 · Supabase PostgreSQL · Vercel

## Pages

| Route | Purpose |
| --- | --- |
| `/pos` | Checkout: category tabs, search, cart (qty ±, price override for flexible items, stylist, line & bill discounts), PRA/FBR tax summary |
| `/invoices` | Invoice list, today's totals, PRA/FBR sync status |
| `/invoices/[id]` | 80mm thermal receipt with QR codes, print, retry fiscal sync |
| `/services` | Catalog & Tax Manager: add/edit services and retail goods, prices, tax overrides, active toggle |
| `/settings` | PNTN / NTN / STRN, PRA e-IMS & FBR credentials, tax rates, tax-inclusive pricing |

## Setup

1. **Supabase**: create a project, then copy the connection strings from *Project Settings → Database*.
2. `cp .env.example .env` and fill in `POSTGRES_PRISMA_URL` (pooler, port 6543, `?pgbouncer=true`) and `POSTGRES_URL_NON_POOLING` (port 5432).
3. Install, create tables, seed the catalog:
   ```bash
   npm install
   npx prisma db push     # creates the tables in Supabase
   npm run db:seed        # 73 services, 5 sample retail products, 6 sample staff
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

Service lines are posted to PRA e-IMS and retail lines to FBR POS (the `PostData` JSON format) when the POS ID and token are set in `/settings`.
Without credentials, invoices are saved with status `PENDING`. Failed or pending invoices can be re-sent from the receipt page.
**Before going live**, check the endpoint URLs and the `PaymentMode` codes in `src/lib/fiscal.ts` against the integration documents issued with your POS IDs.

Sample retail products and staff in `prisma/seed.ts` are placeholders. Replace them with real stock and staff.
