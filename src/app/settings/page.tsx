import { getSettings, toPublicSettings } from "@/lib/settings";
import SettingsForm from "@/components/settings/SettingsForm";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const settings = await getSettings();
  return <SettingsForm initial={toPublicSettings(settings)} />;
}
