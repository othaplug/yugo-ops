import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { syncDealStage } from "@/lib/hubspot/sync-deal-stage";
import { isFeatureEnabled } from "@/lib/platform-settings";
import { getLegalBranding } from "@/lib/legal-branding";
import { getCompanyPhone, getConfig } from "@/lib/config";
import type { TierFeature } from "./quote-shared";
import {
  buildResidentialTierFeatureBundle,
  mergeResidentialTierMetaFromConfig,
  QUOTE_RESIDENTIAL_TIER_FEATURES_KEY,
  QUOTE_RESIDENTIAL_TIER_META_OVERRIDES_KEY,
} from "@/lib/quotes/residential-tier-quote-display";
import QuotePageClient from "./QuotePageClient";
import MultiScenarioSelector, { type QuoteScenario } from "./MultiScenarioSelector";
import { fetchMoveProjectWithTree } from "@/lib/move-projects/fetch";
import type { MoveProjectQuotePayload } from "./MoveProjectQuoteTimeline";
import QuoteExpired from "./QuoteExpired";
import { isQuoteExpiredForBooking } from "@/lib/quote-expiry";
import { withStorageWeeklyPrice } from "@/lib/quotes/storage-pricing";
import { randomBytes } from "crypto";
import {
  GOOGLE_REVIEW_COUNT_LABEL_KEY,
  resolveGoogleReviewCountLabel,
} from "@/lib/google-review-url";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ quoteId: string }> }) {
  const { quoteId } = await params;
  return { title: `Quote ${quoteId}` };
}

export default async function QuotePage({
  params,
  searchParams,
}: {
  params: Promise<{ quoteId: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { quoteId } = await params;
  const sp = (await searchParams) ?? {};
  const actionRaw = sp.action;
  const action = Array.isArray(actionRaw) ? actionRaw[0] : actionRaw;
  const previewRaw = sp.preview;
  const isAdminPreview =
    previewRaw === "1" || previewRaw === "true" || (Array.isArray(previewRaw) && previewRaw[0] === "1");
  const retryRaw = sp.retry;
  const retryParam = Array.isArray(retryRaw) ? retryRaw[0] : retryRaw;
  const openPaymentRetry =
    retryParam === "1" ||
    String(retryParam || "").toLowerCase() === "true";
  const tokenParam = sp.token;
  const declineTokenFromUrl =
    typeof tokenParam === "string"
      ? tokenParam.trim() || null
      : Array.isArray(tokenParam) && typeof tokenParam[0] === "string"
        ? tokenParam[0].trim() || null
        : null;
  const [supportPhone, brandingEarly, companyHstNumber] = await Promise.all([
    getCompanyPhone(),
    getLegalBranding(),
    getConfig("company_hst_number", ""),
  ]);
  // Use admin client so the quote is found by link regardless of RLS (anon can only see sent/viewed/accepted).
  const admin = createAdminClient();
  const { data: quote, error } = await admin
    .from("quotes")
    .select("*")
    .eq("quote_id", quoteId)
    .single();

  if (error || !quote) {
    return (
      <QuoteExpired
        quoteId={quoteId}
        reason="not_found"
        supportEmail={brandingEarly.email}
        supportTel={supportPhone}
      />
    );
  }

  const st = (quote.status || "").toLowerCase();

  // Booked quotes belong on the dedicated confirmation page, not the tier
  // picker. Skip the redirect when ?view=1 is set so the client (or support)
  // can still inspect the original quote for reference. The /confirmed page
  // links here with ?view=1.
  const viewRaw = sp.view;
  const viewParam = Array.isArray(viewRaw) ? viewRaw[0] : viewRaw;
  const wantsOriginalView = viewParam === "1" || viewParam === "true";
  if (st === "accepted" && !wantsOriginalView) {
    redirect(`/quote/${encodeURIComponent(quoteId)}/confirmed`);
  }

  if (st === "declined") {
    return (
      <QuoteExpired
        quoteId={quoteId}
        reason="declined"
        expiresAt={quote.expires_at}
        supportEmail={brandingEarly.email}
        supportTel={supportPhone}
      />
    );
  }
  if (st === "lost") {
    return (
      <QuoteExpired
        quoteId={quoteId}
        reason="lost"
        expiresAt={quote.expires_at}
        supportEmail={brandingEarly.email}
        supportTel={supportPhone}
      />
    );
  }
  if (st === "expired") {
    return (
      <QuoteExpired
        quoteId={quoteId}
        reason="expired"
        expiresAt={quote.expires_at}
        supportEmail={brandingEarly.email}
        supportTel={supportPhone}
      />
    );
  }
  if (isQuoteExpiredForBooking(quote)) {
    return (
      <QuoteExpired
        quoteId={quoteId}
        reason="expired"
        expiresAt={quote.expires_at}
        supportEmail={brandingEarly.email}
        supportTel={supportPhone}
      />
    );
  }

  let publicActionToken = (
    quote as { public_action_token?: string | null }
  ).public_action_token?.trim();
  if (!publicActionToken) {
    publicActionToken = randomBytes(24).toString("hex");
    await admin
      .from("quotes")
      .update({ public_action_token: publicActionToken })
      .eq("id", quote.id);
  }

  // Mark as viewed + record event (server-side, fire-and-forget).
  // Gated on the ?token= matching the quote's public_action_token so blind
  // enumeration of guessable quote ids can no longer flip sent→viewed or push a
  // HubSpot "viewed" note (CRM pollution / fake engagement). Emailed links now
  // carry this token; a legacy tokenless link still renders the quote, it just
  // won't re-trigger these side effects. Use .eq("status","sent") so only the
  // first genuine view fires the note. Skipped entirely on admin ?preview=1.
  const viewTokenMatches =
    !!declineTokenFromUrl && declineTokenFromUrl === publicActionToken;
  if (!isAdminPreview && viewTokenMatches && (quote.status === "draft" || quote.status === "sent")) {
    admin
      .from("quotes")
      .update({ status: "viewed", viewed_at: new Date().toISOString() })
      .eq("id", quote.id)
      .eq("status", "sent")  // atomic: only updates if still "sent", preventing duplicate HubSpot notes
      .select("id")
      .maybeSingle()
      .then(({ data: updated }) => {
        if (updated) {
          // Only push HubSpot note on the first view (when we actually changed the status)
          pushViewedNoteToHubSpot(quote.quote_id, quote.hubspot_deal_id);
          syncDealStage(quote.hubspot_deal_id, "viewed").catch(() => {});
        }
      });
    // Only log server-side "view" once the quote is client-facing (sent). Draft previews stay off the timeline.
    if (quote.status === "sent") {
      admin
        .from("quote_events")
        .insert({
          quote_id: quote.quote_id,
          event_type: "quote_viewed",
          metadata: { source: "server", service_type: quote.service_type },
        })
        .then(() => {});
    }
  }

  // Fetch contact, add-ons, crew count, move count, and valuation data in parallel
  const [
    contactResult,
    addonsResult,
    crewCountResult,
    moveDateCountResult,
    valTiersResult,
    valUpgradesResult,
    eventFeatResult,
    quoteDisplayCfgResult,
  ] =
    await Promise.all([
    quote.contact_id
      ? admin.from("contacts").select("email").eq("id", quote.contact_id).single()
      : Promise.resolve({ data: null }),
    admin
      .from("addons")
      .select("id, name, slug, description, price, price_type, unit_label, tiers, percent_value, applicable_service_types, excluded_tiers, is_popular, display_order, variant_config")
      .eq("active", true)
      .order("display_order"),
    admin.from("crews").select("id", { count: "exact", head: true }).eq("is_active", true),
    quote.move_date
      ? admin
          .from("moves")
          .select("id", { count: "exact", head: true })
          .eq("scheduled_date", quote.move_date)
          .in("status", ["confirmed", "scheduled", "in_progress"])
      : Promise.resolve({ count: 0 }),
    admin.from("valuation_tiers").select("*").eq("active", true).order("tier_slug"),
    admin.from("valuation_upgrades").select("*").eq("active", true).eq("move_size", quote.move_size ?? "2br"),
    admin.from("platform_config").select("value").eq("key", "event_features").maybeSingle(),
    admin
      .from("platform_config")
      .select("key, value")
      .in("key", [
        QUOTE_RESIDENTIAL_TIER_FEATURES_KEY,
        QUOTE_RESIDENTIAL_TIER_META_OVERRIDES_KEY,
        GOOGLE_REVIEW_COUNT_LABEL_KEY,
      ]),
  ]);

  const contactEmail = contactResult?.data?.email ?? null;
  // Per-quote add-on suppression: slugs the coordinator chose to hide on THIS
  // quote (e.g. a service being confirmed outside the standard scope). Stored on
  // factors_applied.excluded_addon_slugs so it travels with the quote and never
  // touches the global catalog.
  const quoteFactors = (quote as { factors_applied?: Record<string, unknown> | null })
    .factors_applied ?? {};
  const excludedAddonSlugs = new Set(
    (Array.isArray(quoteFactors.excluded_addon_slugs)
      ? (quoteFactors.excluded_addon_slugs as unknown[])
      : []
    )
      .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
      .map((s) => s.trim().toLowerCase()),
  );
  const applicableAddons = (addonsResult?.data ?? [])
    .filter((a) => a.applicable_service_types?.includes(quote.service_type))
    .filter((a) => !excludedAddonSlugs.has(String(a.slug).toLowerCase()))
    // Secure storage is billed per week at a rate that scales with move size
    // (single-item moves use a flat rate).
    .map((a) => withStorageWeeklyPrice(a, quote.move_size, quote.service_type));

  const totalCrews = crewCountResult?.count ?? 4;
  const movesOnDate = moveDateCountResult?.count ?? 0;
  const slotsRemaining = Math.max(0, totalCrews - movesOnDate);

  const valuationEnabled = await isFeatureEnabled("valuation_upgrades");
  const branding = brandingEarly;

  let eventFeatures: TierFeature[] | null = null;
  const rawEv = eventFeatResult?.data?.value;
  if (typeof rawEv === "string" && rawEv.trim()) {
    try {
      const parsed = JSON.parse(rawEv) as unknown;
      if (Array.isArray(parsed)) eventFeatures = parsed as TierFeature[];
    } catch {
      eventFeatures = null;
    }
  }

  const quoteDisplayRows = quoteDisplayCfgResult?.data ?? [];
  const quoteDisplayMap: Record<string, string> = {};
  for (const row of quoteDisplayRows) quoteDisplayMap[row.key] = row.value ?? "";
  const residentialTierFeaturesRaw = quoteDisplayMap[QUOTE_RESIDENTIAL_TIER_FEATURES_KEY];
  const residentialTierBundle = buildResidentialTierFeatureBundle(residentialTierFeaturesRaw);
  const residentialTierFeatures = residentialTierBundle.full;
  const residentialTierMeta = mergeResidentialTierMetaFromConfig(
    quoteDisplayMap[QUOTE_RESIDENTIAL_TIER_META_OVERRIDES_KEY],
  );
  const googleReviewCountLabel = resolveGoogleReviewCountLabel(
    quoteDisplayMap[GOOGLE_REVIEW_COUNT_LABEL_KEY],
  );

  let moveProjectData: MoveProjectQuotePayload | null = null;
  const moveProjectId = (quote as { move_project_id?: string | null }).move_project_id;
  if (moveProjectId) {
    const mpRes = await fetchMoveProjectWithTree(admin, moveProjectId);
    if (!mpRes.error && mpRes.project) {
      moveProjectData = {
        project: mpRes.project as Record<string, unknown>,
        phases: mpRes.phases as MoveProjectQuotePayload["phases"],
      };
    }
  }

  // Multi-scenario: show selector when is_multi_scenario=true and no scenario accepted yet
  const isMultiScenario = !!(quote as { is_multi_scenario?: boolean }).is_multi_scenario;
  const acceptedScenarioId = (quote as { accepted_scenario_id?: string | null }).accepted_scenario_id ?? null;

  if (isMultiScenario) {
    const { data: scenarios } = await admin
      .from("quote_scenarios")
      .select("*")
      .eq("quote_id", quote.id)
      .order("scenario_number");

    // Honor accepted_scenario_id ONLY if it still resolves to a real scenario.
    // A stale/dangling reference (e.g. scenarios were regenerated, creating new
    // ids) must NOT suppress the picker — that left YG-30298 rendering the base
    // engine price ($500) instead of the scenario options.
    const acceptedExists =
      !!acceptedScenarioId &&
      (scenarios ?? []).some((s: { id?: string }) => s.id === acceptedScenarioId);

    if (!acceptedExists) {
    const { getQuoteTotalWithTaxFromRow, calculateDeposit } = await import("./quote-shared");
    const { totalWithTax } = getQuoteTotalWithTaxFromRow(quote);
    const baseTotalWithTax = totalWithTax > 0 ? totalWithTax : null;
    const serviceTypeStr = String((quote as { service_type?: string | null }).service_type ?? "local_move");
    const baseDepositAmount = baseTotalWithTax != null ? calculateDeposit(serviceTypeStr, baseTotalWithTax) : null;

    return (
      <MultiScenarioSelector
        quoteId={quoteId}
        publicActionToken={publicActionToken!}
        scenarios={(scenarios ?? []) as QuoteScenario[]}
        basePrice={(quote as { custom_price?: number | null }).custom_price ?? null}
        baseTotalWithTax={baseTotalWithTax}
        baseDepositAmount={baseDepositAmount}
        serviceType={serviceTypeStr}
        moveDate={(quote as { move_date?: string | null }).move_date ?? null}
      />
    );
    }
  }

  return (
    <QuotePageClient
      quote={quote}
      addons={applicableAddons}
      contactEmail={contactEmail}
      slotsRemaining={slotsRemaining}
      valuationTiers={valuationEnabled ? (valTiersResult?.data ?? []) : []}
      valuationUpgrades={valuationEnabled ? (valUpgradesResult?.data ?? []) : []}
      branding={{
        companyLegal: branding.companyLegal,
        brand: branding.brand,
        email: branding.email,
        address: branding.address,
        hstNumber: companyHstNumber,
      }}
      eventFeatures={eventFeatures}
      residentialTierFeatures={residentialTierFeatures}
      residentialTierCardAdditions={residentialTierBundle.cardAdditions}
      residentialTierUseAdditiveCards={residentialTierBundle.useAdditiveCards}
      residentialTierMeta={residentialTierMeta}
      publicActionToken={publicActionToken}
      openDeclineModalOnLoad={action === "decline"}
      declineTokenFromUrl={declineTokenFromUrl}
      openPaymentRetry={openPaymentRetry && String(quote.status || "").toLowerCase() === "payment_failed"}
      moveProjectData={moveProjectData}
      googleReviewCountLabel={googleReviewCountLabel}
      isAdminPreview={isAdminPreview}
    />
  );
}

async function pushViewedNoteToHubSpot(
  quoteId: string,
  hubspotDealId: string | null | undefined,
) {
  if (!hubspotDealId) return;
  const token = process.env.HUBSPOT_ACCESS_TOKEN;
  if (!token) return;

  try {
    const timestamp = new Date().toISOString();
    const noteBody = `Quote ${quoteId} was viewed by the client at ${new Date(timestamp).toLocaleString("en-CA", { timeZone: "America/Toronto" })}.`;

    const noteRes = await fetch("https://api.hubapi.com/crm/v3/objects/notes", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        properties: { hs_timestamp: timestamp, hs_note_body: noteBody },
      }),
    });

    if (!noteRes.ok) return;
    const note = await noteRes.json();

    await fetch(
      `https://api.hubapi.com/crm/v3/objects/notes/${note.id}/associations/deals/${hubspotDealId}/214`,
      { method: "PUT", headers: { Authorization: `Bearer ${token}` } },
    ).catch(() => {});
  } catch {
    // never block page render
  }
}
