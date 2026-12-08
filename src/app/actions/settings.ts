"use server";

import type { FiscalEnvironment } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";

export interface SettingsInput {
  branchName: string;
  branchAddress: string;
  jurisdiction: string;
  pnTnNumber: string;
  ntnNumber: string;
  strnNumber: string;
  praPosId: string;
  /** Empty string keeps the saved token. */
  praApiToken: string;
  clearPraApiToken: boolean;
  praApiUrl: string;
  praEnvironment: FiscalEnvironment;
  fbrPosId: string;
  /** Empty string keeps the saved token. */
  fbrApiToken: string;
  clearFbrApiToken: boolean;
  fbrEnvironment: FiscalEnvironment;
  serviceTaxRate: number;
  goodsTaxRate: number;
  taxInclusivePricing: boolean;
}

export type SaveSettingsResult = { ok: true } | { ok: false; error: string };

const ENVS: FiscalEnvironment[] = ["SANDBOX", "PRODUCTION"];
const opt = (s: string) => s.trim() || null;

export async function saveSettings(input: SettingsInput): Promise<SaveSettingsResult> {
  for (const [label, rate] of [
    ["Service tax rate", input.serviceTaxRate],
    ["Goods tax rate", input.goodsTaxRate],
  ] as const) {
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) return { ok: false, error: `${label} must be between 0 and 100.` };
  }
  if (!ENVS.includes(input.praEnvironment) || !ENVS.includes(input.fbrEnvironment)) {
    return { ok: false, error: "Invalid environment." };
  }
  if (input.praPosId.trim() && !/^\d+$/.test(input.praPosId.trim())) return { ok: false, error: "PRA POS ID must be numeric." };
  if (input.fbrPosId.trim() && !/^\d+$/.test(input.fbrPosId.trim())) return { ok: false, error: "FBR POS ID must be numeric." };
  if (!/^https:\/\//.test(input.praApiUrl.trim())) return { ok: false, error: "PRA API URL must start with https://" };

  const data = {
    branchName: input.branchName.trim() || "Depilex Salon & Beauty Clinic - Bahria Town Phase 7",
    branchAddress: input.branchAddress.trim() || "Bahria Town Phase 7, Rawalpindi, Punjab",
    jurisdiction: input.jurisdiction.trim() || "PUNJAB_PRA",
    pnTnNumber: opt(input.pnTnNumber),
    ntnNumber: opt(input.ntnNumber),
    strnNumber: opt(input.strnNumber),
    praPosId: opt(input.praPosId),
    praApiUrl: input.praApiUrl.trim(),
    praEnvironment: input.praEnvironment,
    fbrPosId: opt(input.fbrPosId),
    fbrEnvironment: input.fbrEnvironment,
    serviceTaxRate: input.serviceTaxRate,
    goodsTaxRate: input.goodsTaxRate,
    taxInclusivePricing: input.taxInclusivePricing,
    ...(input.clearPraApiToken ? { praApiToken: null } : input.praApiToken.trim() ? { praApiToken: input.praApiToken.trim() } : {}),
    ...(input.clearFbrApiToken ? { fbrApiToken: null } : input.fbrApiToken.trim() ? { fbrApiToken: input.fbrApiToken.trim() } : {}),
  };

  try {
    await prisma.taxSettings.upsert({ where: { id: "default" }, update: data, create: { id: "default", ...data } });
  } catch (err) {
    console.error("saveSettings failed", err);
    return { ok: false, error: "Could not save settings." };
  }

  revalidatePath("/", "layout");
  return { ok: true };
}
