import { prisma } from "@/lib/prisma";
import { sortCategories } from "@/lib/types";
import { addDays, formatDay, formatPkTime, isDateString, pkDateString, pkDayStart, pkTimeValue } from "@/lib/dates";
import AppointmentBoard from "@/components/appointments/AppointmentBoard";

export const dynamic = "force-dynamic";

export default async function AppointmentsPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const today = pkDateString();
  const requested = (await searchParams).date;
  const date = isDateString(requested) ? requested : today;

  const [appointments, staff, services] = await Promise.all([
    prisma.appointment.findMany({
      where: { scheduledAt: { gte: pkDayStart(date), lt: pkDayStart(addDays(date, 1)) } },
      orderBy: { scheduledAt: "asc" },
    }),
    prisma.staff.findMany({ select: { id: true, name: true, role: true, isActive: true }, orderBy: { name: "asc" } }),
    prisma.serviceItem.findMany({
      where: { itemType: "SERVICE" },
      select: {
        id: true,
        name: true,
        category: true,
        basePrice: true,
        priceDisplay: true,
        durationMins: true,
        isPriceFlexible: true,
        isActive: true,
      },
      orderBy: [{ category: "asc" }, { code: "asc" }],
    }),
  ]);

  return (
    <AppointmentBoard
      key={date}
      date={date}
      dateLabel={formatDay(date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
      prevDate={addDays(date, -1)}
      nextDate={addDays(date, 1)}
      today={today}
      appointments={appointments.map((a) => ({
        id: a.id,
        clientName: a.clientName,
        clientPhone: a.clientPhone,
        serviceIds: a.serviceIds,
        staffId: a.staffId,
        time: pkTimeValue(a.scheduledAt),
        timeLabel: formatPkTime(a.scheduledAt),
        status: a.status,
        notes: a.notes,
      }))}
      staff={staff}
      services={services}
      categories={sortCategories([...new Set(services.map((s) => s.category))])}
    />
  );
}
