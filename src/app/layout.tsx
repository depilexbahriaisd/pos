import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Depilex POS — Bahria Town Phase 7",
  description: "Point of sale for Depilex Salon & Beauty Clinic, Bahria Town Phase 7, Rawalpindi.",
  icons: { icon: "/logo.png", apple: "/logo.png" },
};

const NAV = [
  { href: "/pos", label: "POS" },
  { href: "/appointments", label: "Appointments" },
  { href: "/clients", label: "Clients" },
  { href: "/invoices", label: "Invoices" },
  { href: "/reports", label: "Reports" },
  { href: "/staff", label: "Staff" },
  { href: "/services", label: "Services & Prices" },
  { href: "/settings", label: "Tax Settings" },
];

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans antialiased">
        <header className="no-print sticky top-0 z-30 border-b border-gray-200 bg-white">
          <div className="mx-auto flex max-w-[1600px] items-center gap-4 px-4 py-2">
            <Link href="/pos" className="flex shrink-0 items-center gap-2">
              <Image src="/logo.png" alt="Depilex" width={44} height={44} priority />
              <span className="hidden text-sm leading-tight sm:block">
                <span className="block font-semibold">Depilex POS</span>
                <span className="block text-xs text-gray-500">Bahria Town Phase 7</span>
              </span>
            </Link>
            <nav className="flex flex-1 gap-1 overflow-x-auto text-sm">
              {NAV.map((n) => (
                <Link
                  key={n.href}
                  href={n.href}
                  className="whitespace-nowrap rounded-md px-3 py-2 font-medium text-gray-700 hover:bg-brand-light hover:text-brand-dark"
                >
                  {n.label}
                </Link>
              ))}
            </nav>
          </div>
        </header>
        <main className="mx-auto max-w-[1600px] px-4 py-4 print:m-0 print:max-w-none print:p-0">{children}</main>
      </body>
    </html>
  );
}
