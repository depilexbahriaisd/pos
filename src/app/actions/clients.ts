"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { normalizePhone } from "@/lib/phone";

export interface ClientMatch {
  id: string;
  name: string;
  phone: string;
  notes: string | null;
  totalVisits: number;
  totalSpent: number;
}

/** Quick lookup for the POS and appointment forms: by phone digits or part of a name. */
export async function searchClients(query: string): Promise<ClientMatch[]> {
  const q = query.trim().slice(0, 60);
  if (q.length < 3) return [];
  const digits = q.replace(/\D/g, "");
  const or: Prisma.ClientWhereInput[] = [{ name: { contains: q, mode: "insensitive" } }];
  if (digits.length >= 3) {
    or.push({ phone: { contains: digits } });
    if (digits.length > 4) or.push({ phone: { contains: `${digits.slice(0, 4)}-${digits.slice(4)}` } });
  }
  try {
    return await prisma.client.findMany({
      where: { OR: or },
      select: { id: true, name: true, phone: true, notes: true, totalVisits: true, totalSpent: true },
      orderBy: [{ totalVisits: "desc" }, { name: "asc" }],
      take: 6,
    });
  } catch (err) {
    console.error("searchClients failed", err);
    return [];
  }
}

export interface ClientInput {
  id?: string;
  name: string;
  phone: string;
  notes: string;
}

export type ClientResult = { ok: true; id: string } | { ok: false; error: string };

export async function saveClient(input: ClientInput): Promise<ClientResult> {
  const name = input.name.trim();
  if (!name) return { ok: false, error: "Name is required." };
  if (name.length > 120) return { ok: false, error: "Name is too long." };
  const phone = normalizePhone(input.phone);
  if (!phone) return { ok: false, error: "Phone must be a mobile number like 0300-1234567." };
  const notes = input.notes.trim().slice(0, 4000) || null;

  try {
    const saved = input.id
      ? await prisma.client.update({ where: { id: input.id }, data: { name, phone, notes }, select: { id: true } })
      : await prisma.client.create({ data: { name, phone, notes }, select: { id: true } });
    revalidatePath("/clients");
    revalidatePath(`/clients/${saved.id}`);
    return { ok: true, id: saved.id };
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return { ok: false, error: `Another client already uses ${phone}.` };
    }
    console.error("saveClient failed", err);
    return { ok: false, error: "Could not save the client." };
  }
}
