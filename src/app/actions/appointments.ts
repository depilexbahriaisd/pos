"use server";

import type { AppointmentStatus } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { normalizePhone } from "@/lib/phone";
import { isDateString } from "@/lib/dates";

export interface AppointmentInput {
  id?: string;
  clientName: string;
  clientPhone: string;
  serviceIds: string[];
  staffId: string | null;
  /** Pakistan business day "YYYY-MM-DD" and 24h time "HH:mm". */
  date: string;
  time: string;
  notes: string;
}

export type AppointmentResult = { ok: true } | { ok: false; error: string };

const STATUSES: AppointmentStatus[] = ["BOOKED", "IN_PROGRESS", "COMPLETED", "CANCELLED"];

export async function saveAppointment(input: AppointmentInput): Promise<AppointmentResult> {
  const clientName = input.clientName.trim();
  if (!clientName) return { ok: false, error: "Client name is required." };
  const clientPhone = normalizePhone(input.clientPhone);
  if (!clientPhone) return { ok: false, error: "Phone must be a mobile number like 0300-1234567." };
  if (!isDateString(input.date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.time)) {
    return { ok: false, error: "Choose a valid date and time." };
  }
  const serviceIds = [...new Set(input.serviceIds)];
  if (!serviceIds.length) return { ok: false, error: "Select at least one service." };
  if (serviceIds.length > 30) return { ok: false, error: "Too many services on one appointment." };

  try {
    const found = await prisma.serviceItem.count({ where: { id: { in: serviceIds }, isActive: true } });
    if (found !== serviceIds.length) return { ok: false, error: "A selected service is no longer available." };

    let staffId: string | null = null;
    if (input.staffId) {
      const staff = await prisma.staff.findFirst({ where: { id: input.staffId, isActive: true }, select: { id: true } });
      if (!staff) return { ok: false, error: "The selected stylist is not available." };
      staffId = staff.id;
    }

    const data = {
      clientName,
      clientPhone,
      serviceIds,
      staffId,
      scheduledAt: new Date(`${input.date}T${input.time}:00+05:00`),
      notes: input.notes.trim().slice(0, 1000) || null,
    };
    if (input.id) {
      const updated = await prisma.appointment.updateMany({
        where: { id: input.id, status: { in: ["BOOKED", "IN_PROGRESS"] } },
        data,
      });
      if (updated.count !== 1) return { ok: false, error: "This appointment can no longer be edited." };
    } else {
      await prisma.appointment.create({ data });
    }
  } catch (err) {
    console.error("saveAppointment failed", err);
    return { ok: false, error: "Could not save the appointment." };
  }
  revalidatePath("/appointments");
  return { ok: true };
}

export async function setAppointmentStatus(id: string, status: AppointmentStatus): Promise<AppointmentResult> {
  if (!STATUSES.includes(status)) return { ok: false, error: "Invalid status." };
  try {
    await prisma.appointment.update({ where: { id }, data: { status } });
  } catch (err) {
    console.error("setAppointmentStatus failed", err);
    return { ok: false, error: "Could not update the appointment." };
  }
  revalidatePath("/appointments");
  return { ok: true };
}

/** "Send to POS Cart": marks the appointment in progress and opens the POS with it pre-loaded. */
export async function sendAppointmentToPos(id: string): Promise<void> {
  await prisma.appointment.updateMany({ where: { id, status: "BOOKED" }, data: { status: "IN_PROGRESS" } });
  revalidatePath("/appointments");
  redirect(`/pos?appointment=${encodeURIComponent(id)}`);
}
