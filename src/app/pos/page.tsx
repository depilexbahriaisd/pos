import { prisma } from "@/lib/prisma";
import { getSettings, toTaxConfig } from "@/lib/settings";
import { catalogItemSelect, sortCategories } from "@/lib/types";
import PosTerminal from "@/components/pos/PosTerminal";

export const dynamic = "force-dynamic";

export default async function PosPage() {
  const [settings, items, staff] = await Promise.all([
    getSettings(),
    prisma.serviceItem.findMany({
      where: { isActive: true },
      select: catalogItemSelect,
      orderBy: [{ category: "asc" }, { code: "asc" }],
    }),
    prisma.staff.findMany({
      where: { isActive: true },
      select: { id: true, name: true, role: true },
      orderBy: { name: "asc" },
    }),
  ]);

  const categories = sortCategories([...new Set(items.map((i) => i.category))]);

  return (
    <PosTerminal
      items={items}
      staff={staff}
      categories={categories}
      taxConfig={toTaxConfig(settings)}
      branchName={settings.branchName}
    />
  );
}
