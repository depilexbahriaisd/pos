"use client";

import { useEffect, useRef, useState } from "react";
import { formatPKR } from "@/lib/pricing-tax";
import { PHONE_PATTERN, formatPhoneInput } from "@/lib/phone";
import { searchClients, type ClientMatch } from "@/app/actions/clients";

interface Props {
  name: string;
  phone: string;
  onChange: (next: { name: string; phone: string }) => void;
  /** Shown under the fields when the phone is new, e.g. "will be saved at checkout". */
  newClientHint?: string;
  required?: boolean;
}

const inputCls = "w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm outline-none focus:border-brand";

/**
 * Client name + phone fields with live lookup against the client directory.
 * Type part of a phone number or name, then pick a match to fill both fields
 * and see the client's visit history and formula / allergy notes.
 */
export default function ClientLookup({ name, phone, onChange, newClientHint, required = false }: Props) {
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<ClientMatch[]>([]);
  const [open, setOpen] = useState(false);
  const [matched, setMatched] = useState<ClientMatch | null>(null);
  const [searched, setSearched] = useState(false);
  const requestId = useRef(0);
  const latest = useRef({ name, phone, onChange });
  latest.current = { name, phone, onChange };

  // Debounced search; stale responses are dropped.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 3) {
      setMatches([]);
      return;
    }
    const id = ++requestId.current;
    const t = window.setTimeout(async () => {
      const found = await searchClients(q);
      if (id !== requestId.current) return;
      setMatches(found);
      setSearched(true);
      const digits = q.replace(/\D/g, "");
      const exact = digits.length === 11 ? found.find((c) => c.phone.replace(/\D/g, "") === digits) : undefined;
      if (exact) {
        setMatched(exact);
        setOpen(false);
        // Typed a known number without a name → fill the name in.
        const now = latest.current;
        if (!now.name.trim()) now.onChange({ name: exact.name, phone: now.phone });
      }
    }, 250);
    return () => window.clearTimeout(t);
  }, [query]);

  // The parent cleared the sale → forget the matched client.
  useEffect(() => {
    if (!phone && !name) {
      setMatched(null);
      setMatches([]);
      setQuery("");
      setSearched(false);
    }
  }, [phone, name]);

  // A phone pre-filled by the parent (e.g. from an appointment) is looked up once.
  useEffect(() => {
    if (PHONE_PATTERN.test(phone)) setQuery(phone);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run for the initial value only
  }, []);

  function pick(c: ClientMatch) {
    setMatched(c);
    setOpen(false);
    onChange({ name: c.name, phone: formatPhoneInput(c.phone) });
  }

  const phoneComplete = PHONE_PATTERN.test(phone);
  const isMatch = matched !== null && matched.phone.replace(/\D/g, "") === phone.replace(/\D/g, "");

  return (
    <div className="relative">
      <div className="grid grid-cols-2 gap-2">
        <input
          value={phone}
          onChange={(e) => {
            const next = formatPhoneInput(e.target.value);
            onChange({ name, phone: next });
            setQuery(next);
            setSearched(false);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => window.setTimeout(() => setOpen(false), 150)}
          placeholder="Phone 03XX-XXXXXXX"
          inputMode="tel"
          autoComplete="off"
          required={required}
          aria-label="Client phone"
          className={inputCls}
        />
        <input
          value={name}
          onChange={(e) => {
            onChange({ name: e.target.value, phone });
            if (!phoneComplete) {
              setQuery(e.target.value);
              setOpen(true);
            }
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => window.setTimeout(() => setOpen(false), 150)}
          placeholder={required ? "Client name" : "Client name (optional)"}
          autoComplete="off"
          required={required}
          aria-label="Client name"
          className={inputCls}
        />
      </div>

      {open && matches.length > 0 && !isMatch && (
        <ul className="absolute inset-x-0 z-20 mt-1 max-h-56 overflow-y-auto rounded-md border border-gray-200 bg-white shadow-lg">
          {matches.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                // onMouseDown fires before the input's blur closes the list.
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(c);
                }}
                className="flex w-full items-baseline justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-brand-light"
              >
                <span className="min-w-0 truncate font-medium">{c.name}</span>
                <span className="shrink-0 font-mono text-xs text-gray-500">{c.phone}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {isMatch && matched && (
        <div className="mt-1.5 rounded-md bg-brand-light px-2 py-1.5 text-xs text-gray-700">
          <p>
            <span className="font-semibold text-brand-dark">Returning client</span> · {matched.totalVisits} visit
            {matched.totalVisits === 1 ? "" : "s"} · {formatPKR(matched.totalSpent)} spent
          </p>
          {matched.notes && <p className="mt-0.5 whitespace-pre-wrap text-gray-800">Notes: {matched.notes}</p>}
        </div>
      )}
      {!isMatch && phoneComplete && searched && newClientHint && (
        <p className="mt-1.5 text-xs text-gray-500">New client — {newClientHint}</p>
      )}
      {!phoneComplete && phone.length > 0 && <p className="mt-1.5 text-xs text-amber-700">Enter the full number: 03XX-XXXXXXX</p>}
    </div>
  );
}
