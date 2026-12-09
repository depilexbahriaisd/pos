import { PrismaClient, type ItemType } from "@prisma/client";

const prisma = new PrismaClient();

interface SeedItem {
  code: string;
  name: string;
  basePrice: number;
  priceDisplay: string;
  durationMins: number;
  isPriceFlexible?: boolean;
  description?: string;
}

const catalog: Record<string, SeedItem[]> = {
  "Body Services": [
    { code: "BD-01", name: "Deep tissue massage", basePrice: 8500, priceDisplay: "Rs. 8,500", durationMins: 60, description: "1 hour" },
    { code: "BD-02", name: "Body massage", basePrice: 5500, priceDisplay: "Rs. 5,500", durationMins: 30, description: "30 mins" },
    { code: "BD-03", name: "Full body scrubbing", basePrice: 7000, priceDisplay: "Rs. 7,000", durationMins: 45 },
    { code: "BD-04", name: "Full body polish", basePrice: 7000, priceDisplay: "Rs. 7,000", durationMins: 45 },
    { code: "BD-05", name: "Full body treatment", basePrice: 15000, priceDisplay: "Rs. 15,000", durationMins: 90, description: "Includes full body scrubbing, polish and massage" },
  ],
  "Waxing / Threading": [
    { code: "WT-01", name: "Eye brow wax", basePrice: 500, priceDisplay: "Rs. 500", durationMins: 15 },
    { code: "WT-02", name: "Eyebrow thread", basePrice: 300, priceDisplay: "Rs. 300", durationMins: 15 },
    { code: "WT-03", name: "Upper lips thread", basePrice: 200, priceDisplay: "Rs. 200", durationMins: 10 },
    { code: "WT-04", name: "Full face wax", basePrice: 2000, priceDisplay: "Rs. 2,000", durationMins: 25 },
    { code: "WT-05", name: "Full face wax with neck", basePrice: 2500, priceDisplay: "Rs. 2,500", durationMins: 30 },
    { code: "WT-06", name: "Chin threading", basePrice: 300, priceDisplay: "Rs. 300", durationMins: 10 },
    { code: "WT-07", name: "Chin waxing", basePrice: 600, priceDisplay: "Rs. 600", durationMins: 15 },
    { code: "WT-08", name: "Forehead threading", basePrice: 300, priceDisplay: "Rs. 300", durationMins: 10 },
    { code: "WT-09", name: "Forehead waxing", basePrice: 600, priceDisplay: "Rs. 600", durationMins: 15 },
    { code: "WT-10", name: "Face side buns wax", basePrice: 700, priceDisplay: "Rs. 700", durationMins: 15 },
    { code: "WT-11", name: "Half arms wax", basePrice: 1000, priceDisplay: "Rs. 1,000", durationMins: 20 },
    { code: "WT-12", name: "Half legs wax", basePrice: 1500, priceDisplay: "Rs. 1,500", durationMins: 25 },
    { code: "WT-13", name: "Full arms wax", basePrice: 2000, priceDisplay: "Rs. 2,000", durationMins: 30 },
    { code: "WT-14", name: "Full legs wax", basePrice: 3000, priceDisplay: "Rs. 3,000", durationMins: 40 },
    { code: "WT-15", name: "Under arms", basePrice: 1000, priceDisplay: "Rs. 1,000", durationMins: 15 },
    { code: "WT-16", name: "Under legs", basePrice: 2500, priceDisplay: "Rs. 2,500", durationMins: 30 },
    { code: "WT-17", name: "Full body wax", basePrice: 8500, priceDisplay: "Rs. 8,500", durationMins: 90 },
  ],
  "Hair Styling & Cuts": [
    { code: "HS-01", name: "Straight Blowdry", basePrice: 2500, priceDisplay: "Rs. 2,500", durationMins: 30 },
    { code: "HS-02", name: "Inward / outward blowdry", basePrice: 3500, priceDisplay: "Rs. 3,500", durationMins: 40 },
    { code: "HS-03", name: "Hairdo", basePrice: 3500, priceDisplay: "Rs. 3,500 – 5,500", isPriceFlexible: true, durationMins: 45 },
    { code: "HC-01", name: "Straight Trim", basePrice: 2000, priceDisplay: "Rs. 2,000", durationMins: 20, description: "1 inch" },
    { code: "HC-02", name: "Haircut", basePrice: 3500, priceDisplay: "Rs. 3,500 – 5,500", isPriceFlexible: true, durationMins: 45 },
    { code: "HC-03", name: "Baby Haircut", basePrice: 2000, priceDisplay: "Rs. 2,000 – 2,500", isPriceFlexible: true, durationMins: 25 },
    { code: "HC-04", name: "Front bangs", basePrice: 1500, priceDisplay: "Rs. 1,500", durationMins: 15 },
  ],
  "Wash & Treatments": [
    { code: "WTX-01", name: "Normal wash", basePrice: 1000, priceDisplay: "Rs. 1,000 – 2,000", isPriceFlexible: true, durationMins: 20 },
    { code: "WTX-02", name: "Protein wash", basePrice: 3500, priceDisplay: "Rs. 3,500 – 5,500", isPriceFlexible: true, durationMins: 35 },
    { code: "WTX-03", name: "Protein Treatment with steam", basePrice: 8000, priceDisplay: "Rs. 8,000 – 15,000", isPriceFlexible: true, durationMins: 60 },
    { code: "WTX-04", name: "Keratin Repairing", basePrice: 18000, priceDisplay: "Starting Rs. 18,000", isPriceFlexible: true, durationMins: 120 },
    { code: "WTX-05", name: "Extenso", basePrice: 22000, priceDisplay: "Starting Rs. 22,000", isPriceFlexible: true, durationMins: 150 },
    { code: "WTX-06", name: "Botox", basePrice: 15000, priceDisplay: "Starting Rs. 15,000", isPriceFlexible: true, durationMins: 90 },
    { code: "WTX-07", name: "Nanoplastia", basePrice: 25000, priceDisplay: "Starting Rs. 25,000", isPriceFlexible: true, durationMins: 150 },
    { code: "WTX-08", name: "Hair oiling, massage and wash", basePrice: 2500, priceDisplay: "Rs. 2,500", durationMins: 40 },
    { code: "WTX-09", name: "Hair oiling with neck, shoulder massage", basePrice: 4500, priceDisplay: "Rs. 4,500", durationMins: 50 },
  ],
  "Dye / Highlights": [
    { code: "DH-01", name: "Natural shade dye", basePrice: 10000, priceDisplay: "Starting Rs. 10,000", isPriceFlexible: true, durationMins: 90 },
    { code: "DH-02", name: "Fashion shade dye", basePrice: 15000, priceDisplay: "Starting Rs. 15,000", isPriceFlexible: true, durationMins: 120 },
    { code: "DH-03", name: "Highlights", basePrice: 25000, priceDisplay: "Starting Rs. 25,000", isPriceFlexible: true, durationMins: 150 },
    { code: "DH-04", name: "Balayage", basePrice: 30000, priceDisplay: "Starting Rs. 30,000", isPriceFlexible: true, durationMins: 180 },
    { code: "DH-05", name: "Per foil highlights", basePrice: 1500, priceDisplay: "Rs. 1,500", isPriceFlexible: true, durationMins: 15 },
    { code: "DH-06", name: "Per foil balayage", basePrice: 2500, priceDisplay: "Rs. 2,500", isPriceFlexible: true, durationMins: 15 },
    { code: "DH-07", name: "Per foil funky colour", basePrice: 3000, priceDisplay: "Rs. 3,000", isPriceFlexible: true, durationMins: 15 },
    { code: "DH-08", name: "Box dye application", basePrice: 3000, priceDisplay: "Rs. 3,000", durationMins: 30, description: "One box" },
  ],
  "Manicure & Pedicure": [
    { code: "MP-01", name: "Essential Manicure", basePrice: 1500, priceDisplay: "Rs. 1,500", durationMins: 30 },
    { code: "MP-02", name: "Essential pedicure", basePrice: 1500, priceDisplay: "Rs. 1,500", durationMins: 35 },
    { code: "MP-03", name: "Whitening manicure", basePrice: 2000, priceDisplay: "Rs. 2,000", durationMins: 35 },
    { code: "MP-04", name: "Whitening pedicure", basePrice: 2000, priceDisplay: "Rs. 2,000", durationMins: 40 },
    { code: "MP-05", name: "Opi manicure", basePrice: 2500, priceDisplay: "Rs. 2,500", durationMins: 40 },
    { code: "MP-06", name: "Opi pedicure", basePrice: 2500, priceDisplay: "Rs. 2,500", durationMins: 45 },
    { code: "MP-07", name: "Paraffin manicure", basePrice: 2500, priceDisplay: "Rs. 2,500", durationMins: 45 },
    { code: "MP-08", name: "Paraffin pedicure", basePrice: 2500, priceDisplay: "Rs. 2,500", durationMins: 45 },
    { code: "MP-09", name: "Luxury manicure", basePrice: 3000, priceDisplay: "Rs. 3,000", durationMins: 50, description: "Nail paint is included in luxury manicure pedi only" },
    { code: "MP-10", name: "Luxury pedicure", basePrice: 3000, priceDisplay: "Rs. 3,000", durationMins: 50, description: "Nail paint is included in luxury manicure pedi only" },
    { code: "MP-11", name: "Nail paint application", basePrice: 500, priceDisplay: "Rs. 500 each", durationMins: 15 },
    { code: "MP-12", name: "Nail filling/buffing", basePrice: 500, priceDisplay: "Rs. 500", durationMins: 15 },
    { code: "MP-13", name: "Hand and feet polisher", basePrice: 1500, priceDisplay: "Rs. 1,500", durationMins: 30 },
    { code: "MP-14", name: "Paraffin hand and feet", basePrice: 1500, priceDisplay: "Rs. 1,500", durationMins: 30 },
  ],
  "Facials & Skin Care": [
    { code: "FS-01", name: "Herbal cleansing", basePrice: 3000, priceDisplay: "Rs. 3,000", durationMins: 30 },
    { code: "FS-02", name: "Guinot cleansing", basePrice: 5500, priceDisplay: "Rs. 5,500", durationMins: 45 },
    { code: "FS-03", name: "Blackheads removing", basePrice: 1000, priceDisplay: "Rs. 1,000", durationMins: 20 },
    { code: "FS-04", name: "Herbal Facial", basePrice: 3500, priceDisplay: "Rs. 3,500", durationMins: 45 },
    { code: "FS-05", name: "Whitening Facial", basePrice: 4500, priceDisplay: "Rs. 4,500", durationMins: 60 },
    { code: "FS-06", name: "Jansen Facial", basePrice: 6000, priceDisplay: "Rs. 6,000", durationMins: 60 },
    { code: "FS-07", name: "Thalgo Facial", basePrice: 8000, priceDisplay: "Rs. 8,000", durationMins: 75 },
    { code: "FS-08", name: "Guinot Facial", basePrice: 8000, priceDisplay: "Rs. 8,000", durationMins: 75 },
    { code: "FS-09", name: "Hydra Basic", basePrice: 8000, priceDisplay: "Rs. 8,000", durationMins: 60 },
    { code: "FS-10", name: "Hydra combination", basePrice: 12000, priceDisplay: "Rs. 12,000", durationMins: 75 },
    { code: "FS-11", name: "Hydra signature", basePrice: 18000, priceDisplay: "Rs. 18,000", durationMins: 120, description: "Hydra with Guinot and Thalgo, rollers, ice globes, led therapy, head massage and 20 mins body Massage" },
    { code: "FS-12", name: "Eye patch", basePrice: 2000, priceDisplay: "Rs. 2,000", durationMins: 20 },
    { code: "FS-13", name: "Sheet Mask, ice rollers, jade rollers, lifting massage", basePrice: 5000, priceDisplay: "Rs. 5,000", durationMins: 40 },
  ],
};

// Sample retail products — replace with the branch's actual stock.
const retailProducts: (SeedItem & { pctOrHsCode: string })[] = [
  { code: "RP-01", name: "Keratin Care Shampoo 250ml", basePrice: 3200, priceDisplay: "Rs. 3,200", durationMins: 0, pctOrHsCode: "3305.1000" },
  { code: "RP-02", name: "Repair Hair Serum 100ml", basePrice: 2800, priceDisplay: "Rs. 2,800", durationMins: 0, pctOrHsCode: "3305.9000" },
  { code: "RP-03", name: "Sunblock SPF 50 75ml", basePrice: 2500, priceDisplay: "Rs. 2,500", durationMins: 0, pctOrHsCode: "3304.9900" },
  { code: "RP-04", name: "Gentle Facial Cleanser 150ml", basePrice: 1800, priceDisplay: "Rs. 1,800", durationMins: 0, pctOrHsCode: "3304.9900" },
  { code: "RP-05", name: "Nail Paint Bottle", basePrice: 900, priceDisplay: "Rs. 900", durationMins: 0, pctOrHsCode: "3304.3000" },
];

// Sample Phase 7 staff — replace with real names/phones in the database.
const staff = [
  { id: "staff-p7-01", name: "Senior Stylist 1", role: "Senior Hair Stylist", phone: "0300-0000001", commissionPct: 10 },
  { id: "staff-p7-02", name: "Stylist 2", role: "Hair Stylist / Colourist", phone: "0300-0000002", commissionPct: 8 },
  { id: "staff-p7-03", name: "Beautician 1", role: "Beautician (Facials & Skin)", phone: "0300-0000003", commissionPct: 8 },
  { id: "staff-p7-04", name: "Beautician 2", role: "Beautician (Waxing / Threading)", phone: "0300-0000004", commissionPct: 6 },
  { id: "staff-p7-05", name: "Therapist 1", role: "Body Therapist", phone: "0300-0000005", commissionPct: 8 },
  { id: "staff-p7-06", name: "Nail Technician 1", role: "Manicure & Pedicure", phone: "0300-0000006", commissionPct: 6 },
];

function toRow(item: SeedItem, category: string, itemType: ItemType, pctOrHsCode: string) {
  return {
    code: item.code,
    name: item.name,
    description: item.description ?? null,
    category,
    itemType,
    basePrice: item.basePrice,
    priceDisplay: item.priceDisplay,
    isPriceFlexible: item.isPriceFlexible ?? false,
    durationMins: item.durationMins,
    pctOrHsCode,
    isActive: true,
  };
}

/**
 * Keep the client directory consistent (safe to run on every deploy):
 *  - phones saved before the 03XX-XXXXXXX format was enforced get their dash;
 *  - visit count and total spend are recomputed from completed invoices.
 */
async function backfillClients() {
  const undashed = await prisma.client.findMany({
    where: { NOT: { phone: { contains: "-" } } },
    select: { id: true, phone: true },
  });
  let reformatted = 0;
  for (const c of undashed) {
    let digits = c.phone.replace(/D/g, "");
    if (digits.startsWith("92") && digits.length === 12) digits = `0${digits.slice(2)}`;
    if (!/^03d{9}$/.test(digits)) continue;
    const phone = `${digits.slice(0, 4)}-${digits.slice(4)}`;
    if (await prisma.client.findUnique({ where: { phone }, select: { id: true } })) continue; // already taken
    await prisma.client.update({ where: { id: c.id }, data: { phone } });
    reformatted += 1;
  }

  const recomputed = await prisma.$executeRaw`
    UPDATE "Client" c
    SET "totalVisits" = COALESCE(s.visits, 0), "totalSpent" = COALESCE(s.spent, 0)
    FROM "Client" c2
    LEFT JOIN (
      SELECT "clientId", COUNT(*)::int AS visits, SUM("grandTotal")::float8 AS spent
      FROM "Invoice"
      WHERE "status" = 'COMPLETED' AND "clientId" IS NOT NULL
      GROUP BY "clientId"
    ) s ON s."clientId" = c2."id"
    WHERE c."id" = c2."id"
      AND (c."totalVisits" <> COALESCE(s.visits, 0) OR c."totalSpent" <> COALESCE(s.spent, 0))`;
  console.log(`Seed: ${reformatted} client phones reformatted, ${recomputed} client totals recomputed.`);
}

async function main() {
  await prisma.taxSettings.upsert({
    where: { id: "default" },
    update: {},
    create: { id: "default" },
  });

  // The first release shipped a placeholder PRA URL. Move it to the endpoint PRA publishes.
  const OLD_PRA_URL = "https://ims.pral.com.pk/ims/api/Live/PostData";
  for (const env of ["SANDBOX", "PRODUCTION"] as const) {
    await prisma.taxSettings.updateMany({
      where: { praApiUrl: OLD_PRA_URL, praEnvironment: env },
      data: { praApiUrl: `https://ims.pral.com.pk/ims/${env === "PRODUCTION" ? "production" : "sandbox"}/api/Live/PostData` },
    });
  }

  const rows = [
    ...Object.entries(catalog).flatMap(([category, items]) =>
      items.map((item) => toRow(item, category, "SERVICE", "9810.0000")),
    ),
    ...retailProducts.map((p) => toRow(p, "Retail Products", "RETAIL_PRODUCT", p.pctOrHsCode)),
  ];

  if (process.env.SEED_OVERWRITE === "1") {
    // Reset every seeded item to the values in this file.
    for (const row of rows) {
      await prisma.serviceItem.upsert({ where: { code: row.code }, update: row, create: row });
    }
    console.log(`Seed: ${rows.length} catalog items reset to seed values.`);
  } else {
    // Default: add missing items only — never overwrite prices edited in /services.
    const added = await prisma.serviceItem.createMany({ data: rows, skipDuplicates: true });
    console.log(`Seed: ${added.count} new catalog items added (${rows.length - added.count} already existed).`);
  }

  // Placeholder staff are only created on a brand-new database. Once the team is
  // managed in /staff they are never re-added, renamed or reactivated.
  if ((await prisma.staff.count()) === 0) {
    const staffAdded = await prisma.staff.createMany({ data: staff, skipDuplicates: true });
    console.log(`Seed: ${staffAdded.count} placeholder staff added — replace them in /staff.`);
  }

  await backfillClients();
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
