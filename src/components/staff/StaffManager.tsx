"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { formatPhoneInput } from "@/lib/phone";
import { saveStaff, setStaffActive } from "@/app/actions/staff";

export interface StaffRecord {
  id: string;
  name: string;
  role: string;
  phone: string;
  commissionPct: number;
  isActive: boolean;
}

interface FormState {
  id?: string;
  name: string;
  role: string;
  phone: string;
  commissionPct: string;
  isActive: boolean;
}

const EMPTY: FormState = { name: "", role: "", phone: "", commissionPct: "0", isActive: true };

const ROLE_SUGGESTIONS = [
  "Senior Hair Stylist",
  "Hair Stylist / Colourist",
  "Beautician (Facials & Skin)",
  "Beautician (Waxing / Threading)",
  "Body Therapist",
  "Manicure & Pedicure",
];

const inputCls =
  "w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20";

export default function StaffManager({ staff }: { staff: StaffRecord[] }) {
  const router = useRouter();
  const [form, setForm] = useState<FormState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const active = staff.filter((s) => s.isActive).length;

  function openForm(next: FormState) {
    setError(null);
    setForm(next);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setError(null);
    startTransition(async () => {
      const result = await saveStaff({
        id: form.id,
        name: form.name,
        role: form.role,
        phone: form.phone,
        commissionPct: Number.parseFloat(form.commissionPct),
        isActive: form.isActive,
      });
      if (result.ok) {
        setForm(null);
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  }

  function toggle(s: StaffRecord) {
    setError(null);
    startTransition(async () => {
      const result = await setStaffActive(s.id, !s.isActive);
      if (result.ok) router.refresh();
      else setError(result.error);
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Staff</h1>
          <p className="text-sm text-gray-500">
            {active} active · {staff.length - active} inactive — stylists and beauticians at Bahria Town Phase 7
          </p>
        </div>
        <button
          type="button"
          onClick={() => openForm(EMPTY)}
          className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark"
        >
          + Add staff member
        </button>
      </div>

      {form && (
        <form onSubmit={submit} className="rounded-lg border border-brand bg-white p-4">
          <h2 className="mb-3 font-semibold">{form.id ? "Edit staff member" : "New staff member"}</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label htmlFor="staff-name" className="mb-1 block text-xs font-medium text-gray-600">
                Name
              </label>
              <input
                id="staff-name"
                required
                autoFocus
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor="staff-role" className="mb-1 block text-xs font-medium text-gray-600">
                Role
              </label>
              <input
                id="staff-role"
                required
                list="staff-roles"
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value })}
                placeholder="e.g. Senior Hair Stylist"
                className={inputCls}
              />
              <datalist id="staff-roles">
                {ROLE_SUGGESTIONS.map((r) => (
                  <option key={r} value={r} />
                ))}
              </datalist>
            </div>
            <div>
              <label htmlFor="staff-phone" className="mb-1 block text-xs font-medium text-gray-600">
                Phone
              </label>
              <input
                id="staff-phone"
                required
                inputMode="tel"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: formatPhoneInput(e.target.value) })}
                placeholder="03XX-XXXXXXX"
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor="staff-commission" className="mb-1 block text-xs font-medium text-gray-600">
                Commission (%)
              </label>
              <input
                id="staff-commission"
                type="number"
                required
                min={0}
                max={100}
                step="any"
                value={form.commissionPct}
                onChange={(e) => setForm({ ...form, commissionPct: e.target.value })}
                className={inputCls}
              />
            </div>
          </div>
          <label className="mt-3 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
              className="h-4 w-4 accent-[#558b2f]"
            />
            Active — appears in the POS and appointment booking
          </label>
          {error && <p className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <div className="mt-4 flex gap-2">
            <button
              type="submit"
              disabled={isPending}
              className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
            >
              {isPending ? "Saving…" : "Save"}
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

      <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-xs uppercase text-gray-500">
            <tr>
              <th className="px-3 py-2">Name</th>
              <th className="px-3 py-2">Role</th>
              <th className="px-3 py-2">Phone</th>
              <th className="px-3 py-2 text-right">Commission</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {staff.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-8 text-center text-gray-400">
                  No staff yet. Add your first stylist.
                </td>
              </tr>
            )}
            {staff.map((s) => (
              <tr key={s.id} className={`border-t border-gray-100 ${s.isActive ? "" : "text-gray-400"}`}>
                <td className="px-3 py-2 font-medium">{s.name}</td>
                <td className="px-3 py-2">{s.role}</td>
                <td className="whitespace-nowrap px-3 py-2 font-mono text-xs">{s.phone}</td>
                <td className="px-3 py-2 text-right">{s.commissionPct}%</td>
                <td className="px-3 py-2">
                  <span
                    className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                      s.isActive ? "bg-green-100 text-green-800" : "bg-gray-100 text-gray-500"
                    }`}
                  >
                    {s.isActive ? "Active" : "Inactive"}
                  </span>
                </td>
                <td className="whitespace-nowrap px-3 py-2 text-right">
                  <button
                    type="button"
                    onClick={() =>
                      openForm({
                        id: s.id,
                        name: s.name,
                        role: s.role,
                        phone: formatPhoneInput(s.phone),
                        commissionPct: String(s.commissionPct),
                        isActive: s.isActive,
                      })
                    }
                    className="mr-3 text-xs font-medium text-brand-dark hover:underline"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => toggle(s)}
                    className={`text-xs font-medium hover:underline disabled:opacity-50 ${s.isActive ? "text-red-700" : "text-brand-dark"}`}
                  >
                    {s.isActive ? "Deactivate" : "Reactivate"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-gray-500">
        Deactivated staff keep their sales and commission history. Commission rates apply to the Staff Revenue &amp; Commission
        report, including past periods.
      </p>
    </div>
  );
}
