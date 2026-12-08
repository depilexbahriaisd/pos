import "server-only";
import type { TaxSettings } from "@prisma/client";
import { prisma } from "./prisma";
import type { TaxConfig } from "./pricing-tax";

/** Load the single settings row, creating it with defaults on first use. */
export async function getSettings(): Promise<TaxSettings> {
  return prisma.taxSettings.upsert({
    where: { id: "default" },
    update: {},
    create: { id: "default" },
  });
}

export function toTaxConfig(s: TaxSettings): TaxConfig {
  return {
    serviceTaxRate: s.serviceTaxRate,
    goodsTaxRate: s.goodsTaxRate,
    taxInclusivePricing: s.taxInclusivePricing,
  };
}

/** Settings safe to send to the browser (API tokens removed). */
export type PublicSettings = Omit<TaxSettings, "praApiToken" | "fbrApiToken" | "updatedAt"> & {
  hasPraApiToken: boolean;
  hasFbrApiToken: boolean;
};

export function toPublicSettings(s: TaxSettings): PublicSettings {
  const { praApiToken, fbrApiToken, updatedAt: _updatedAt, ...rest } = s;
  void _updatedAt;
  return { ...rest, hasPraApiToken: Boolean(praApiToken), hasFbrApiToken: Boolean(fbrApiToken) };
}
