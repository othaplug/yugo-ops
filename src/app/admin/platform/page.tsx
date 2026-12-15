export const metadata = { title: "Platform Settings" };
export const dynamic = "force-dynamic";
export const revalidate = 0;

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { redirect } from "next/navigation";
import PlatformSettingsClient from "./PlatformSettingsClient";
import { BackToSettingsOverview } from "../components/BackToSettingsOverview";
import { PageHeader } from "@/design-system/admin/layout";
import { isSuperAdminEmail } from "@/lib/super-admin";
import { getPlatformToggles } from "@/lib/platform-settings";
import {
  QUOTE_RESIDENTIAL_TIER_FEATURES_KEY,
  QUOTE_RESIDENTIAL_TIER_META_OVERRIDES_KEY,
} from "@/lib/quotes/residential-tier-quote-display";
import {
  normalizeDisplayDateFormatPreset,
  resolveStoredDateFormat,
} from "@/lib/display-date-format";

export default async function PlatformPage() {
  const supabase = await createClient();
  const db = createAdminClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: platformUser } = await db
    .from("platform_users")
    .select("role")
    .eq("user_id", user?.id)
    .single();
  const isSuperAdmin = isSuperAdminEmail(user?.email);
  const isOwner = isSuperAdmin || platformUser?.role === "owner";
  if (!isOwner) redirect("/admin");

  const toggles = await getPlatformToggles();
  const initialToggles = {
    crewTracking: toggles.crew_tracking,
    partnerPortal: toggles.partner_portal,
    autoInvoicing: toggles.auto_invoicing,
  };

  const { data: reviewConfig } = await db
    .from("platform_config")
    .select("key, value")
    .in("key", [
      "auto_review_requests",
      "google_review_url",
      "google_review_count_label",
      "display_date_locale",
      "display_date_format",
    ]);
  const reviewConfigMap: Record<string, string> = {};
  for (const r of reviewConfig ?? []) reviewConfigMap[r.key] = r.value ?? "";
  const initialReviewConfig = {
    autoReviewRequests:
      reviewConfigMap.auto_review_requests === "true" ||
      reviewConfigMap.auto_review_requests === "1",
    googleReviewUrl:
      reviewConfigMap.google_review_url ||
      "https://search.google.com/local/writereview?placeid=ChIJSawTMx3L1IkRTruIM3pOAwg",
    googleReviewCountLabel: reviewConfigMap.google_review_count_label || "",
  };
  const initialDisplayDateFormat = normalizeDisplayDateFormatPreset(
    resolveStoredDateFormat(
      reviewConfigMap.display_date_format,
      reviewConfigMap.display_date_locale,
    ),
  );

  let crewsResult = await db
    .from("crews")
    .select("id, name, members, active, phone")
    .order("name");
  if (
    crewsResult.error &&
    String(crewsResult.error.message).includes("active")
  ) {
    crewsResult = (await db
      .from("crews")
      .select("id, name, members")
      .order("name")) as typeof crewsResult;
  }
  const crews = crewsResult.data || [];

  // Look up tablet phone numbers from registered_devices for each team
  const { data: activeDevices } = await db
    .from("registered_devices")
    .select("default_team_id, phone")
    .eq("is_active", true)
    .not("phone", "is", null)
    .order("last_active_at", { ascending: false });
  const devicePhoneByTeam: Record<string, string> = {};
  for (const dev of activeDevices || []) {
    if (
      dev.default_team_id &&
      dev.phone &&
      !devicePhoneByTeam[dev.default_team_id]
    ) {
      devicePhoneByTeam[dev.default_team_id] = dev.phone;
    }
  }

  const { data: quoteDisplayCfg } = await db
    .from("platform_config")
    .select("key, value")
    .in("key", [
      QUOTE_RESIDENTIAL_TIER_FEATURES_KEY,
      QUOTE_RESIDENTIAL_TIER_META_OVERRIDES_KEY,
    ]);
  const quoteDisplayMap: Record<string, string> = {};
  for (const r of quoteDisplayCfg ?? []) quoteDisplayMap[r.key] = r.value ?? "";
  const initialQuoteResidentialDisplay = {
    tierFeaturesJson:
      quoteDisplayMap[QUOTE_RESIDENTIAL_TIER_FEATURES_KEY] ?? "",
    tierMetaOverridesJson:
      quoteDisplayMap[QUOTE_RESIDENTIAL_TIER_META_OVERRIDES_KEY] ?? "",
  };

  const initialTeams = crews.map(
    (c: {
      id: string;
      name: string;
      members?: unknown[];
      active?: boolean;
      phone?: string;
    }) => ({
      id: c.id,
      label: c.name,
      memberIds: (Array.isArray(c.members) ? c.members : [])
        .map((m: unknown) => {
          if (m == null) return "";
          if (typeof m === "string") return m.trim();
          if (typeof m === "object" && m !== null && "name" in m)
            return String((m as { name?: unknown }).name ?? "").trim();
          return String(m).trim();
        })
        .filter(Boolean),
      active:
        typeof (c as { active?: boolean }).active === "boolean"
          ? (c as { active: boolean }).active
          : true,
      phone: devicePhoneByTeam[c.id] || (c as { phone?: string }).phone || "",
    }),
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <BackToSettingsOverview />
        <PageHeader
          eyebrow="Settings"
          title="Platform settings"
          description="Operational toggles, teams, rate templates, fleet, integrations, and more. Section-indexed with inline edit."
        />
      </div>
      <PlatformSettingsClient
        initialTeams={initialTeams}
        initialToggles={initialToggles}
        initialReviewConfig={initialReviewConfig}
        initialDisplayDateFormat={initialDisplayDateFormat}
        initialQuoteResidentialDisplay={initialQuoteResidentialDisplay}
        currentUserId={user?.id}
        isSuperAdmin={isSuperAdmin}
      />
    </div>
  );
}
