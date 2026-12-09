import { prisma } from "@/lib/prisma";
import { getSettings, toTaxConfig } from "@/lib/settings";
import { catalogItemSelect, sortCategories } from "@/lib/types";
import PosTerminal, { type PosPreload } from "@/components/pos/PosTerminal";
import { formatDay, formatPkTime, pkDateString } from "@/lib/dates";

export const dynamic = "force-dynamic";

export default async function PosPage({ searchParams }: { searchParams: Promise<{ appointment?: string }> }) {
  const { appointment: appointmentId } = await searchParams;
  const [settings, items, staff, appointment] = await Promise.all([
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
    appointmentId
      ? prisma.appointment.findFirst({ where: { id: appointmentId, status: { in: ["BOOKED", "IN_PROGRESS"] } } })
      : null,
  ]);

  // "Send to POS Cart": pre-load the booked services, stylist and client.
  let preload: PosPreload | null = null;
  if (appointment) {
    const available = new Set(items.map((i) => i.id));
    const lines = appointment.serviceIds
      .filter((id) => available.has(id))
      .map((itemId) => ({ itemId, staffId: appointment.staffId }));
    preload = {
      appointmentId: appointment.id,
      label: `${appointment.clientName} · ${formatDay(pkDateString(appointment.scheduledAt), { day: "numeric", month: "short" })}, ${formatPkTime(appointment.scheduledAt)}`,
      clientName: appointment.clientName,
      clientPhone: appointment.clientPhone,
      missing: appointment.serviceIds.length - lines.length,
      lines,
    };
  }

  const categories = sortCategories([...new Set(items.map((i) => i.category))]);

  return (
    <PosTerminal
      key={preload?.appointmentId ?? "walk-in"}
      preload={preload}
      items={items}
      staff={staff}
      categories={categories}
      taxConfig={toTaxConfig(settings)}
      branchName={settings.branchName}
    />
  );
}
