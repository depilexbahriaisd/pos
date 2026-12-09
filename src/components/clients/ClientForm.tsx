"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { formatPhoneInput } from "@/lib/phone";
import { saveClient } from "@/app/actions/clients";

interface Props {
  /** Omit to create a new client. */
  client?: { id: string; name: string; phone: string; notes: string | null };
  /** After creating, open the new client's page. */
  redirectOnCreate?: boolean;
  onDone?: () => void;
}

const inputCls =
  "w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20";

export default function ClientForm({ client, redirectOnCreate = false, onDone }: Props) {
  const router = useRouter();
  const [name, setName] = useState(client?.name ?? "");
  const [phone, setPhone] = useState(formatPhoneInput(client?.phone ?? ""));
  const [notes, setNotes] = useState(client?.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [isPending, startTransition] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    startTransition(async () => {
      const result = await saveClient({ id: client?.id, name, phone, notes });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      if (!client && redirectOnCreate) {
        router.push(`/clients/${result.id}`);
        return;
      }
      setSaved(true);
      onDone?.();
      router.refresh();
    });
  }

  const idp = client?.id ?? "new";
  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={`client-name-${idp}`} className="mb-1 block text-xs font-medium text-gray-600">
            Name
          </label>
          <input
            id={`client-name-${idp}`}
            required
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setSaved(false);
            }}
            className={inputCls}
          />
        </div>
        <div>
          <label htmlFor={`client-phone-${idp}`} className="mb-1 block text-xs font-medium text-gray-600">
            Phone
          </label>
          <input
            id={`client-phone-${idp}`}
            required
            inputMode="tel"
            value={phone}
            onChange={(e) => {
              setPhone(formatPhoneInput(e.target.value));
              setSaved(false);
            }}
            placeholder="03XX-XXXXXXX"
            className={inputCls}
          />
        </div>
      </div>
      <div>
        <label htmlFor={`client-notes-${idp}`} className="mb-1 block text-xs font-medium text-gray-600">
          Formula &amp; allergy notes
        </label>
        <textarea
          id={`client-notes-${idp}`}
          rows={5}
          value={notes}
          onChange={(e) => {
            setNotes(e.target.value);
            setSaved(false);
          }}
          placeholder={"Hair dye formula: e.g. 6.3 + 7.0 (1:1), 20 vol, 35 min\nAllergies: e.g. PPD sensitivity — patch test first\nPreferences: …"}
          className={inputCls}
        />
      </div>
      {error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={isPending}
          className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
        >
          {isPending ? "Saving…" : client ? "Save changes" : "Add client"}
        </button>
        {saved && <span className="text-sm text-green-700">Saved.</span>}
      </div>
    </form>
  );
}
