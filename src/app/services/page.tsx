import { prisma } from "@/lib/prisma";
import { getSettings } from "@/lib/settings";
import { catalogItemSelect, sortCategories } from "@/lib/types";
import CatalogManager from "@/components/services/CatalogManager";

export const dynamic = "force-dynamic";

export default async function ServicesPage() {
  const [items, settings] = await Promise.all([
    prisma.serviceItem.findMany({ select: catalogItemSelect, orderBy: [{ category: "asc" }, { code: "asc" }] }),
    getSettings(),
  ]);
  const categories = sortCategories([...new Set(items.map((i) => i.category))]);

  return (
    <CatalogManager
      items={items}
      categories={categories}
      serviceTaxRate={settings.serviceTaxRate}
      goodsTaxRate={settings.goodsTaxRate}
    />
  );
}
