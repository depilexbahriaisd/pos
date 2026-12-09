"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { AppointmentStatus } from "@prisma/client";
import { formatPKR } from "@/lib/pricing-tax";
import { formatPhoneInput } from "@/lib/phone";
import { saveAppointment, sendAppointmentToPos, setAppointmentStatus } from "@/app/actions/appointments";
import ClientLookup from "@/components/clients/ClientLookup";

export interface BoardService {
  id: string;
  name: string;
  category: string;
  basePrice: number;
  priceDisplay: string;
  durationMins: number;
  isPriceFlexible: boolean;
  isActive: boolean;
}

export interface BoardStaff {
  id: string;
  name: string;
  role: string;
  isActive: boolean;
}

export interface BoardAppointment {
  id: string;
  clientName: string;
  clientPhone: string;
  serviceIds: string[];
  staffId: string | null;
  /** "HH:mm" 24h and display label, both in Pakistan time. */
  time: string;
  timeLabel: string;
  status: AppointmentStatus;
  notes: string | null;
}

interface Props {
  date: string;
  dateLabel: string;
  prevDate: string;
  nextDate: string;
  today: string;
  appointments: BoardAppointment[];
  staff: BoardStaff[];
  services: BoardService[];
  categories: string[];
}

interface FormState {
  id?: string;
  clientName: string;
  clientPhone: string;
  serviceIds: string[];
  staffId: string;
  date: string;
  time: string;
  notes: string;
}

const STATUS_LABEL: Record<AppointmentStatus, string> = {
  BOOKED: "Booked",
  IN_PROGRESS: "In progress",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};
const STATUS_STYLE: Record<AppointmentStatus, string> = {
  BOOKED: "bg-sky-100 text-sky-800",
  IN_PROGRESS: "bg-amber-100 text-amber-800",
  COMPLETED: "bg-green-100 text-green-800",
  CANCELLED: "bg-gray-100 text-gray-500",
};

const UNASSIGNED = "";
const inputCls =
  "w-full rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20";
const btnCls = "rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-gray-50";

function duration(mins: number): string {
  if (mins < 60) return `${mins} min`;
  return `${Math.floor(mins / 60)}h${mins % 60 ? ` ${mins % 60}m` : ""}`;
}

export default function AppointmentBoard({
  date,
  dateLabel,
  prevDate,
  nextDate,
  today,
  appointments,
  staff,
  services,
  categories,
}: Props) {
  const router = useRouter();
  const [form, setForm] = useState<FormState | null>(null);
  const [serviceSearch, setServiceSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const serviceById = useMemo(() => new Map(services.map((s) => [s.id, s])), [services]);
  const activeStaff = staff.filter((s) => s.isActive);

  // One column per active stylist, plus anyone inactive who still has a booking today, plus "Any stylist".
  const columns = useMemo(() => {
    const booked = new Set(appointments.map((a) => a.staffId).filter(Boolean));
    const cols = staff
      .filter((s) => s.isActive || booked.has(s.id))
      .map((s) => ({ id: s.id, name: s.name, role: s.role, items: appointments.filter((a) => a.staffId === s.id) }));
    const known = new Set(staff.map((s) => s.id));
    const unassigned = appointments.filter((a) => !a.staffId || !known.has(a.staffId));
    return [{ id: UNASSIGNED, name: "Any stylist", role: "Not assigned yet", items: unassigned }, ...cols];
  }, [appointments, staff]);

  const counts = appointments.reduce(
    (a, x) => ({ ...a, [x.status]: (a[x.status] ?? 0) + 1 }),
    {} as Partial<Record<AppointmentStatus, number>>,
  );

  function newForm(staffId = UNASSIGNED): FormState {
    return { clientName: "", clientPhone: "", serviceIds: [], staffId, date, time: "12:00", notes: "" };
  }

  function openForm(next: FormState) {
    setError(null);
    setServiceSearch("");
    setForm(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setError(null);
    startTransition(async () => {
      const result = await saveAppointment({
        id: form.id,
        clientName: form.clientName,
        clientPhone: form.clientPhone,
        serviceIds: form.serviceIds,
        staffId: form.staffId || null,
        date: form.date,
        time: form.time,
        notes: form.notes,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      const movedDay = form.date !== date;
      setForm(null);
      if (movedDay) router.push(`/appointments?date=${form.date}`);
      else router.refresh();
    });
  }

  function changeStatus(id: string, status: AppointmentStatus) {
    setError(null);
    startTransition(async () => {
      const result = await setAppointmentStatus(id, status);
      if (result.ok) router.refresh();
      else setError(result.error);
    });
  }

  function sendToPos(id: string) {
    setError(null);
    startTransition(async () => {
      await sendAppointmentToPos(id);
    });
  }

  const selected = form ? form.serviceIds.map((id) => serviceById.get(id)).filter((s): s is BoardService => Boolean(s)) : [];
  const selectedMins = selected.reduce((a, s) => a + s.durationMins, 0);
  const selectedPrice = selected.reduce((a, s) => a + s.basePrice, 0);
  const anyFlexible = selected.some((s) => s.isPriceFlexible);
  const q = serviceSearch.trim().toLowerCase();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Appointments</h1>
          <p className="text-sm text-gray-500">
            {dateLabel} · {appointments.length} booking{appointments.length === 1 ? "" : "s"}
            {(["BOOKED", "IN_PROGRESS", "COMPLETED", "CANCELLED"] as const)
              .filter((s) => counts[s])
              .map((s) => ` · ${counts[s]} ${STATUS_LABEL[s].toLowerCase()}`)
              .join("")}
          </p>
        </div>
        <button
          type="button"
          onClick={() => openForm(newForm())}
          className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark"
        >
          + Book appointment
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-gray-200 bg-white p-3">
        <Link href={`/appointments?date=${prevDate}`} className={btnCls}>
          ← Previous day
        </Link>
        {date !== today && (
          <Link href="/appointments" className={btnCls}>
            Today
          </Link>
        )}
        <Link href={`/appointments?date=${nextDate}`} className={btnCls}>
          Next day →
        </Link>
        <form method="get" className="flex items-center gap-2">
          <input
            key={date}
            type="date"
            name="date"
            defaultValue={date}
            required
            aria-label="Jump to date"
            className="rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm outline-none focus:border-brand"
          />
          <button type="submit" className={btnCls}>
            Go
          </button>
        </form>
      </div>

      {/* ---------------- Booking form ---------------- */}
      {form && (
        <form onSubmit={submit} className="rounded-lg border border-brand bg-white p-4">
          <h2 className="mb-3 font-semibold">{form.id ? "Edit appointment" : "New appointment"}</h2>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-3">
              <div>
                <p className="mb-1 text-xs font-medium text-gray-600">Client</p>
                <ClientLookup
                  required
                  name={form.clientName}
                  phone={form.clientPhone}
                  onChange={(c) => setForm((f) => (f ? { ...f, clientName: c.name, clientPhone: c.phone } : f))}
                  newClientHint="they are added to Clients when the visit is billed."
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="appt-date" className="mb-1 block text-xs font-medium text-gray-600">
                    Date
                  </label>
                  <input
                    id="appt-date"
                    type="date"
                    required
                    value={form.date}
                    onChange={(e) => setForm({ ...form, date: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label htmlFor="appt-time" className="mb-1 block text-xs font-medium text-gray-600">
                    Time
                  </label>
                  <input
                    id="appt-time"
                    type="time"
                    required
                    step={300}
                    value={form.time}
                    onChange={(e) => setForm({ ...form, time: e.target.value })}
                    className={inputCls}
                  />
                </div>
              </div>
              <div>
                <label htmlFor="appt-staff" className="mb-1 block text-xs font-medium text-gray-600">
                  Stylist
                </label>
                <select
                  id="appt-staff"
                  value={form.staffId}
                  onChange={(e) => setForm({ ...form, staffId: e.target.value })}
                  className={inputCls}
                >
                  <option value="">Any stylist</option>
                  {activeStaff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.role})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="appt-notes" className="mb-1 block text-xs font-medium text-gray-600">
                  Notes (optional)
                </label>
                <textarea
                  id="appt-notes"
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="e.g. Bridal trial, bring reference photos"
                  className={inputCls}
                />
              </div>
            </div>

            <div>
              <div className="mb-1 flex items-baseline justify-between gap-2">
                <p className="text-xs font-medium text-gray-600">Services</p>
                <p className="text-xs text-gray-600">
                  {selected.length} selected
                  {selected.length > 0 && ` · ${duration(selectedMins)} · ${anyFlexible ? "from " : ""}${formatPKR(selectedPrice)}`}
                </p>
              </div>
              <input
                type="search"
                value={serviceSearch}
                onChange={(e) => setServiceSearch(e.target.value)}
                placeholder="Filter services…"
                aria-label="Filter services"
                className={`${inputCls} mb-2`}
              />
              <div className="max-h-64 overflow-y-auto rounded-md border border-gray-200">
                {categories.map((cat) => {
                  const items = services.filter(
                    (s) =>
                      s.category === cat &&
                      (s.isActive || form.serviceIds.includes(s.id)) &&
                      (!q || s.name.toLowerCase().includes(q) || cat.toLowerCase().includes(q)),
                  );
                  if (!items.length) return null;
                  return (
                    <fieldset key={cat}>
                      <legend className="sticky top-0 w-full bg-gray-50 px-3 py-1 text-[11px] font-semibold uppercase text-gray-500">
                        {cat}
                      </legend>
                      {items.map((s) => (
                        <label key={s.id} className="flex cursor-pointer items-center gap-2 px-3 py-1.5 text-sm hover:bg-brand-light">
                          <input
                            type="checkbox"
                            checked={form.serviceIds.includes(s.id)}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                serviceIds: e.target.checked
                                  ? [...form.serviceIds, s.id]
                                  : form.serviceIds.filter((id) => id !== s.id),
                              })
                            }
                            className="h-4 w-4 accent-[#558b2f]"
                          />
                          <span className="min-w-0 flex-1 truncate">{s.name}</span>
                          <span className="shrink-0 text-xs text-gray-500">{s.priceDisplay}</span>
                        </label>
                      ))}
                    </fieldset>
                  );
                })}
              </div>
            </div>
          </div>

          {error && <p className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <div className="mt-4 flex gap-2">
            <button
              type="submit"
              disabled={isPending}
              className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
            >
              {isPending ? "Saving…" : form.id ? "Save changes" : "Book appointment"}
            </button>
            <button
              type="button"
              onClick={() => setForm(null)}
              className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-gray-50"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {!form && error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {/* ---------------- Schedule board ---------------- */}
      <div className="flex gap-3 overflow-x-auto pb-2">
        {columns.map((col) => (
          <section key={col.id || "any"} className="flex w-72 shrink-0 flex-col rounded-lg border border-gray-200 bg-white">
            <header className="flex items-start justify-between gap-2 border-b border-gray-200 px-3 py-2">
              <div className="min-w-0">
                <h2 className="truncate text-sm font-semibold">{col.name}</h2>
                <p className="truncate text-xs text-gray-500">{col.role}</p>
              </div>
              <button
                type="button"
                onClick={() => openForm(newForm(col.id))}
                className="shrink-0 rounded-md border border-gray-300 px-2 py-0.5 text-xs font-medium text-brand-dark hover:bg-brand-light"
                aria-label={`Book with ${col.name}`}
              >
                + Book
              </button>
            </header>
            <div className="flex-1 space-y-2 p-2">
              {col.items.length === 0 && <p className="py-6 text-center text-xs text-gray-400">No bookings</p>}
              {col.items.map((a) => {
                const svcs = a.serviceIds.map((id) => serviceById.get(id));
                const mins = svcs.reduce((sum, s) => sum + (s?.durationMins ?? 0), 0);
                const open = a.status === "BOOKED" || a.status === "IN_PROGRESS";
                return (
                  <article
                    key={a.id}
                    className={`rounded-md border p-2.5 text-sm ${
                      a.status === "CANCELLED" ? "border-gray-200 bg-gray-50 text-gray-400" : "border-gray-200"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold">
                        {a.timeLabel}
                        {mins > 0 && <span className="ml-1.5 text-xs font-normal text-gray-500">{duration(mins)}</span>}
                      </p>
                      <span className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium ${STATUS_STYLE[a.status]}`}>
                        {STATUS_LABEL[a.status]}
                      </span>
                    </div>
                    <p className={`mt-1 font-medium ${a.status === "CANCELLED" ? "line-through" : ""}`}>{a.clientName}</p>
                    <p className="font-mono text-xs text-gray-500">{a.clientPhone}</p>
                    <ul className="mt-1.5 list-inside list-disc text-xs text-gray-700">
                      {svcs.map((s, i) => (
                        <li key={i} className="truncate">
                          {s?.name ?? "Removed service"}
                        </li>
                      ))}
                    </ul>
                    {a.notes && <p className="mt-1.5 whitespace-pre-wrap text-xs italic text-gray-600">{a.notes}</p>}

                    {open && (
                      <div className="mt-2.5 space-y-1.5">
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => sendToPos(a.id)}
                          className="w-full rounded-md bg-brand px-2 py-1.5 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
                        >
                          Send to POS Cart
                        </button>
                        <div className="flex justify-between text-xs font-medium">
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() =>
                              openForm({
                                id: a.id,
                                clientName: a.clientName,
                                clientPhone: formatPhoneInput(a.clientPhone),
                                serviceIds: a.serviceIds.filter((id) => serviceById.has(id)),
                                staffId: activeStaff.some((s) => s.id === a.staffId) ? (a.staffId ?? "") : "",
                                date,
                                time: a.time,
                                notes: a.notes ?? "",
                              })
                            }
                            className="text-brand-dark hover:underline"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => changeStatus(a.id, "CANCELLED")}
                            className="text-red-700 hover:underline"
                          >
                            Cancel booking
                          </button>
                        </div>
                      </div>
                    )}
                    {a.status === "CANCELLED" && (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => changeStatus(a.id, "BOOKED")}
                        className="mt-2 text-xs font-medium text-brand-dark hover:underline"
                      >
                        Restore booking
                      </button>
                    )}
                  </article>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
