import { prisma } from "@/lib/prisma";
import StaffManager from "@/components/staff/StaffManager";

export const dynamic = "force-dynamic";

export default async function StaffPage() {
  const staff = await prisma.staff.findMany({
    select: { id: true, name: true, role: true, phone: true, commissionPct: true, isActive: true },
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
  });
  return <StaffManager staff={staff} />;
}
