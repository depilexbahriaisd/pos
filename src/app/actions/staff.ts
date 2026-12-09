"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { normalizePhone } from "@/lib/phone";

export interface StaffInput {
  id?: string;
  name: string;
  role: string;
  phone: string;
  commissionPct: number;
  isActive: boolean;
}

export type StaffResult = { ok: true } | { ok: false; error: string };

function refresh() {
  revalidatePath("/staff");
  revalidatePath("/pos");
  revalidatePath("/appointments");
  revalidatePath("/reports");
}

export async function saveStaff(input: StaffInput): Promise<StaffResult> {
  const name = input.name.trim();
  const role = input.role.trim();
  if (!name) return { ok: false, error: "Name is required." };
  if (!role) return { ok: false, error: "Role is required." };
  const phone = normalizePhone(input.phone);
  if (!phone) return { ok: false, error: "Phone must be a mobile number like 0300-1234567." };
  if (!Number.isFinite(input.commissionPct) || input.commissionPct < 0 || input.commissionPct > 100) {
    return { ok: false, error: "Commission must be between 0 and 100%." };
  }

  const data = { name, role, phone, commissionPct: input.commissionPct, isActive: input.isActive };
  try {
    if (input.id) await prisma.staff.update({ where: { id: input.id }, data });
    else await prisma.staff.create({ data });
  } catch (err) {
    console.error("saveStaff failed", err);
    return { ok: false, error: "Could not save the staff member." };
  }
  refresh();
  return { ok: true };
}

/** Deactivated staff keep their sales history but no longer appear in the POS or bookings. */
export async function setStaffActive(id: string, isActive: boolean): Promise<StaffResult> {
  try {
    await prisma.staff.update({ where: { id }, data: { isActive } });
  } catch (err) {
    console.error("setStaffActive failed", err);
    return { ok: false, error: "Could not update the staff member." };
  }
  refresh();
  return { ok: true };
}
