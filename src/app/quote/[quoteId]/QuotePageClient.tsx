"use client"; // Design and palette (wine, forest, cream) are the source of truth for all client-facing UI. Do not change.

import React, {
  useState,
  useMemo,
  useCallback,
  useRef,
  useEffect,
  Fragment,
} from "react";
import { useRouter } from "next/navigation";
import SchedulingAlternativesCard from "./SchedulingAlternativesCard";
import SeasonalPricingPreview from "@/components/SeasonalPricingPreview";
import {
  Check,
  CaretDown as ChevronDown,
  CaretUp as ChevronUp,
  Plus,
  X,
  Calendar,
} from "@phosphor-icons/react";
import {
  type Quote,
  type Addon,
  type AddonSelection,
  type TierData,
  type TierFeature,
  type ValuationTier,
  type ValuationUpgrade,
  type HighValueDeclaration,
  findValuationUpgrade,
  TAX_RATE,
  WINE,
  CREAM,
  FOREST,
  FOREST_BODY,
  FOREST_MUTED,
  HERO_SUBTITLE,
  HERO_META_LABEL,
  HERO_META_VALUE,
  QUOTE_EYEBROW_CLASS,
  QUOTE_SECTION_H2_CLASS,
  type ResidentialQuoteTierMetaMap,
  HERO_CONFIG,
  SERVICE_LABEL,
  MOVE_SIZE_LABELS,
  fmtPrice,
  fmtPricePerLb,
  fmtDate,
  quoteArrivalTimeWindowLabel,
  shouldShowQuoteInventorySectionByMoveSize,
  expiresLabel,
  expiresValue,
} from "./quote-shared";

import YugoLogo from "@/components/YugoLogo";
import YugoMarketingFooter from "@/components/YugoMarketingFooter";
import { isQuoteExpiredForBooking } from "@/lib/quote-expiry";
import { cleanItemName } from "@/lib/text/dedash";
import { itemTagLabel, normalizeItemTags } from "@/lib/inventory/item-tags";
import { getCrewForTier } from "@/lib/quotes/crew-and-truck-minimums";
import { formatMoveDate, formatPlatformDisplay } from "@/lib/date-format";
import { DEFAULT_GOOGLE_REVIEW_COUNT_LABEL } from "@/lib/google-review-url";

/* ── Packing kit contents: centralized in @/lib/quotes/packing-kit-contents ── */
import {
  PACKING_KIT_TIER_INDEX_BY_SIZE as PACKING_KIT_TIER_IDX,
  packingKitContentsByIndex,
} from "@/lib/quotes/packing-kit-contents";

/** Slugs for tiered packing kit, surfaced first when the list is collapsed (mobile + desktop). */
const PACKING_KIT_ADDON_SLUGS = new Set([
  "packing_materials",
  "packing_materials_kit",
  "packing_materials_premium",
]);
import SquarePaymentForm from "@/components/payments/SquarePaymentForm";
import ContractSign, {
  type ContractQuoteData,
  type ContractAddon,
} from "@/components/booking/ContractSign";
import ResidentialLayout from "./layouts/ResidentialLayout";
import ProgressBar from "./ProgressBar";
import {
  EstateExperienceSection,
  estateCtaButtonClassCompact,
  ESTATE_ON_WINE,
  ESTATE_PAGE_BG,
  ESTATE_ROSE,
} from "./estate-quote-ui";
import {
  SIGNATURE_PAGE_BG,
  SIGNATURE_CTA,
  signatureCtaButtonClassCompact,
} from "./signature-quote-ui";
import {
  premiumShellKind,
  premiumShellInk,
  premiumShellSectionBorderClass,
  premiumShellRuleRgba,
  type PremiumShellKind,
} from "./quote-premium-shell";
import LongDistanceLayout from "./layouts/LongDistanceLayout";
import OfficeLayout from "./layouts/OfficeLayout";
import MoveProjectQuoteTimeline, {
  type MoveProjectQuotePayload,
} from "./MoveProjectQuoteTimeline";
import ClientBuildingIntelCard from "./ClientBuildingIntelCard";
import {
  calculateEstateDays,
  buildEstateScheduleLines,
  estateScheduleHeadline,
} from "@/lib/quotes/estate-schedule";
import type { ProjectQuoteBreakdown } from "@/lib/move-projects/residential-project-quote-lines";
import SingleItemLayout from "./layouts/SingleItemLayout";
import WhiteGloveLayout from "./layouts/WhiteGloveLayout";
import SpecialtyLayout from "./layouts/SpecialtyLayout";
import B2BOneOffLayout from "./layouts/B2BOneOffLayout";
import EventLayout from "./layouts/EventLayout";
import LabourOnlyLayout from "./layouts/LabourOnlyLayout";
import BinRentalLayout from "./layouts/BinRentalLayout";
import { abbreviateAddressRegions } from "@/lib/address-abbrev";
import { formatAddressWithUnit } from "@/lib/address-format";
import {
  pickupLocationsFromQuote,
  dropoffLocationsFromQuote,
  abbreviateLocationRows,
  accessLabel,
} from "@/lib/quotes/quote-address-display";
import {
  getVisibleAddons,
  isAddonHiddenForTier,
  ESTATE_ADDON_SECTION_PREAMBLE,
  estateAddonDisplayName,
} from "@/lib/quotes/addon-visibility";
import { STORAGE_ADDON_SLUG, STORAGE_MAX_WEEKS } from "@/lib/quotes/storage-pricing";
import { lookupTVMountCell, type TVMountType } from "@/lib/quotes/tv-mount-matrix";
import { TVMountClientPicker } from "./TVMountClientPicker";
import { formatAddressForDisplay } from "@/lib/format-text";
import { getDisplayLabel, VALUATION_TIER_LABELS } from "@/lib/displayLabels";
import { SafeText } from "@/components/SafeText";
import {
  detectSingleItemMode,
  getSingleItemQuoteCopy,
} from "@/lib/quotes/single-item-copy";
import { resolvePaymentPolicy } from "@/lib/payments/policy";
import {
  getB2BQuoteHero,
  getLogisticsLoadingUnloadingFeature,
  isB2BDeliveryQuoteServiceType,
  isB2BInvoiceQuote,
  b2bVerticalUsesPackageLeadIcon,
  isClientLogisticsDeliveryServiceType,
} from "@/lib/quotes/b2b-quote-copy";
import { quoteShowsCargoInsuranceTrust } from "@/lib/quotes/quote-cargo-insurance-trust";
import {
  getResolvedMoveIncludes,
  mergeTierFeatureListsPreferLater,
} from "@/lib/quotes/residential-tier-quote-display";

/* ═══════════════════════════════════════════════════
   Main Client Component
   ═══════════════════════════════════════════════════ */

const TRUCK_LUXURY: Record<string, string> = {
  // "Extended Sprinter van" matches the Estate schedule label and the
  // operator-confirmed vehicle for studio / partial / 1BR moves.
  sprinter: "Extended Sprinter van",
  "16ft": "16ft fully equipped moving truck",
  "20ft": "20ft dedicated moving truck",
  "24ft": "24ft full-capacity moving truck",
  "26ft": "26ft maximum-capacity moving truck",
};

/**
 * Display safety-net for the truck recommendation. Mirrors the shared
 * crew-and-truck-minimums.ts so display, engine, Estate schedule, and
 * admin form all agree. Inlined here (rather than imported) because
 * QuotePageClient is a "use client" boundary and the shared lib pulls
 * in displayLabel which would force unnecessary client bundle weight;
 * the constants below are kept in lockstep with the lib by code review.
 */
const TRUCK_FLOOR_BY_MOVE_SIZE: Record<string, string> = {
  // Studio / partial / 1BR all use the Extended Sprinter van (operator
  // decision 2026-05). UI surfaces "sprinter" as "Extended Sprinter van"
  // via the TRUCK_LUXURY map above.
  studio: "sprinter",
  partial: "sprinter",
  "1br": "sprinter",
  "2br": "16ft",
  "3br": "24ft",
  "4br": "24ft",
  "5br_plus": "26ft",
};
const TRUCK_SIZE_RANK = [
  "none",
  "sprinter",
  "16ft",
  "20ft",
  "24ft",
  "26ft",
] as const;
function flooredTruckLabel(
  truckPrimary: string | null | undefined,
  moveSize: string | null | undefined,
  truckSecondary?: string | null,
): string {
  const key = String(moveSize ?? "").toLowerCase();
  const floor = TRUCK_FLOOR_BY_MOVE_SIZE[key] ?? "16ft";
  const floorIdx = TRUCK_SIZE_RANK.indexOf(floor as (typeof TRUCK_SIZE_RANK)[number]);
  const truckIdx = truckPrimary
    ? TRUCK_SIZE_RANK.indexOf(truckPrimary as (typeof TRUCK_SIZE_RANK)[number])
    : -1;
  const effective =
    truckIdx === -1 || truckIdx < floorIdx ? floor : (truckPrimary as string);
  const base = TRUCK_LUXURY[effective] ?? effective;
  if (!truckSecondary) return base;
  // The second vehicle is shown for what it actually is. A sprinter/van is a
  // support van; a full truck size is a second moving truck (operators add a
  // 2nd 26ft on large/estate moves) — don't mislabel it as a "support van".
  const sec = String(truckSecondary).toLowerCase();
  if (sec === "sprinter" || sec === "van" || sec === "none" || sec === "") {
    return `${base} + support van`;
  }
  if (sec === effective) {
    // Two identical trucks, e.g. "Two 26ft maximum-capacity moving trucks".
    return `Two ${base.replace(/\btruck\b/, "trucks")}`;
  }
  return `${base} + ${TRUCK_LUXURY[sec] ?? truckSecondary}`;
}

/**
 * Default the size tier of a tiered add-on (packing, unpacking, materials kit)
 * to the quote's move size, so toggling packing on a 4BR quote prices at the
 * 4BR tier instead of silently defaulting to the cheapest (Studio) tier. The
 * client can still change it in the dropdown. Matches by parsed size rank so it
 * works across add-ons with 5 tiers (…4BR+) or 6 (…5+BR), and clamps a move
 * size larger than the add-on's top tier to that top tier.
 */
function sizeRank(label: string | null | undefined): number {
  const t = String(label ?? "").toLowerCase();
  if (/studio|bachelor|partial/.test(t)) return 0;
  const m = t.match(/(\d+)/);
  return m ? parseInt(m[1], 10) : 0;
}
function tierIndexForMoveSize(
  tiers: { label?: string }[] | null | undefined,
  moveSize: string | null | undefined,
): number {
  if (!Array.isArray(tiers) || tiers.length === 0) return 0;
  const moveRank = sizeRank(moveSize);
  let best = 0;
  let bestRank = -1;
  for (let i = 0; i < tiers.length; i++) {
    const r = sizeRank(tiers[i]?.label);
    if (r <= moveRank && r >= bestRank) {
      bestRank = r;
      best = i;
    }
  }
  return best;
}

/** Client delivery / B2B, replaces residential "Your Move Includes" copy. */
const LOGISTICS_INCLUSION_FEATURES: TierFeature[] = [
  {
    card: "Dedicated delivery vehicle",
    title: "Dedicated delivery vehicle",
    desc: "Climate-controlled transport, sized for your shipment",
  },
  {
    card: "Professional crew",
    title: "Professional crew",
    desc: "Licensed, insured logistics professionals",
  },
  {
    card: "Protective wrapping",
    title: "Protective wrapping for freight",
    desc: "Blankets and pads to protect items in transit",
  },
  {
    card: "Loading & unloading",
    title: "Loading & unloading",
    desc: "Careful handling at pickup and delivery",
  },
  {
    card: "Site protection",
    title: "Floor & entryway protection",
    desc: "Runners, booties, and corner guards where needed",
  },
  {
    card: "Equipment included",
    title: "Standard equipment included",
    desc: "Dollies, straps, and tools as required",
  },
  {
    card: "Valuation",
    title: "Valuation per your selection",
    desc: "Coverage as shown in Your Protection below",
  },
  {
    card: "Tracking",
    title: "Shipment visibility",
    desc: "Track your delivery status from your device",
  },
];

const UNIVERSAL_LOGISTICS_FEATURES: TierFeature[] = [
  {
    key: "accountability",
    card: "Accountability",
    title: "Professional accountability",
    desc: "Your shipment, protected and documented",
  },
];

/**
 * White Glove inclusions, a premium move-or-delivery service. Same slots as
 * the logistics grid but with elevated, non-commercial copy (no "freight",
 * "logistics professionals", or "shipment" language).
 */
const WHITE_GLOVE_INCLUSION_FEATURES: TierFeature[] = [
  {
    card: "Dedicated vehicle",
    title: "Dedicated white glove vehicle",
    desc: "Clean, climate-controlled transport, sized for your items",
  },
  {
    card: "Specialist crew",
    title: "Professional crew",
    desc: "Licensed, insured, background-checked specialists",
  },
  {
    card: "Premium wrapping",
    title: "Premium wrapping and padding",
    desc: "Blankets, pads, and protection for every item",
  },
  {
    card: "Careful placement",
    title: "Careful handling and placement",
    desc: "Hand-carried and set down exactly where you want it",
  },
  {
    card: "Site protection",
    title: "Floor and entryway protection",
    desc: "Runners, booties, and corner guards where needed",
  },
  {
    card: "Equipment included",
    title: "All equipment included",
    desc: "Dollies, straps, and tools as required",
  },
  {
    card: "Valuation",
    title: "Valuation per your selection",
    desc: "Coverage as shown in Your Protection below",
  },
  {
    card: "Documentation",
    title: "Photo documentation",
    desc: "Before and after photos at pickup and delivery",
  },
];

/**
 * White Glove protection riders: full replacement value (Estate-level
 * coverage), total coverage scaling up to $50k / $100k, $0 deductible. The
 * $100k tier matches the residential Estate insurance upgrade ($10k per item,
 * zero deductible). Prices are coordinator-tunable. Applies to BOTH White
 * Glove variants (delivery and service).
 */
type WhiteGloveRider = {
  id: string;
  totalCoverage: number;
  perItem: number;
  deductible: number;
  price: number;
};
const WHITE_GLOVE_RIDERS: WhiteGloveRider[] = [
  { id: "wg_50k", totalCoverage: 50000, perItem: 10000, deductible: 0, price: 300 },
  { id: "wg_100k", totalCoverage: 100000, perItem: 10000, deductible: 0, price: 500 },
];

const LOGISTICS_VEHICLE_LABELS: Record<string, string> = {
  sprinter: "Dedicated Sprinter cargo van",
  "16ft": "16ft climate-controlled box truck",
  "20ft": "20ft dedicated delivery truck",
  "24ft": "24ft delivery truck",
  "26ft": "26ft delivery truck",
};

export default function QuotePageClient({
  quote,
  addons: allAddons,
  contactEmail,
  slotsRemaining,
  valuationTiers = [],
  valuationUpgrades = [],
  branding,
  eventFeatures = null,
  residentialTierFeatures,
  residentialTierCardAdditions = { signature: [], estate: [] },
  residentialTierUseAdditiveCards = { signature: false, estate: false },
  residentialTierMeta,
  publicActionToken = "",
  openDeclineModalOnLoad = false,
  declineTokenFromUrl = null,
  openPaymentRetry = false,
  moveProjectData = null,
  googleReviewCountLabel = DEFAULT_GOOGLE_REVIEW_COUNT_LABEL,
  isAdminPreview = false,
}: {
  quote: Quote;
  addons: Addon[];
  contactEmail?: string | null;
  slotsRemaining?: number;
  valuationTiers?: ValuationTier[];
  valuationUpgrades?: ValuationUpgrade[];
  branding: {
    companyLegal: string;
    brand: string;
    email: string;
    address: string;
    hstNumber: string;
  };
  eventFeatures?: TierFeature[] | null;
  residentialTierFeatures: Record<string, TierFeature[]>;
  residentialTierCardAdditions?: {
    signature: TierFeature[];
    estate: TierFeature[];
  };
  residentialTierUseAdditiveCards?: { signature: boolean; estate: boolean };
  residentialTierMeta: ResidentialQuoteTierMetaMap;
  /** Server-issued token for decline + follow-up email links */
  publicActionToken?: string;
  openDeclineModalOnLoad?: boolean;
  declineTokenFromUrl?: string | null;
  /** Deep-link to payment after deposit failure (?retry=1) */
  openPaymentRetry?: boolean;
  moveProjectData?: MoveProjectQuotePayload | null;
  /** Trust bar headline from platform_config `google_review_count_label` */
  googleReviewCountLabel?: string;
  /** Suppress all engagement tracking when admin is previewing the quote */
  isAdminPreview?: boolean;
}) {
  // Long-distance now runs the residential tier engine, so it renders the same
  // premium ResidentialLayout (with a transit surcharge + a few LD-aware copy
  // deltas gated on is_long_distance). Falls back to LongDistanceLayout only
  // for a legacy LD quote that has no tiers.
  const isResidential =
    (quote.service_type === "local_move" || quote.service_type === "long_distance") &&
    !!quote.tiers;
  /**
   * White Glove is a unique, premium service (it can be a move OR a delivery).
   * It gets the same dark-green Signature shell + flow as the residential
   * Signature tier, but with single custom pricing and no tier/customize step.
   */
  const isWhiteGlove = quote.service_type === "white_glove";
  /**
   * Single-item and specialty jobs are premium standalone hauls where a client
   * might be shipping a $30k painting or a $50k antique. They get the same
   * rich default coverage + rider ladder as White Glove (Standard Protection
   * $5/lb up to $30k, plus $50k / $100k upgrade riders) so the Protection
   * section actually reassures instead of showing a token $0.60/lb line.
   */
  const isPremiumStandaloneItem =
    quote.service_type === "single_item" ||
    quote.service_type === "specialty";
  /**
   * Events move high-value freight (festival kits, staging, AV) for a premium
   * brand — a token $0.60/lb released-value default reimburses ~$30 on a damaged
   * 50lb case and reads as budget movers. Events get the same rich default as
   * White Glove: Standard Protection $5/lb (included) + $50k / $100k riders.
   */
  const isEvent = quote.service_type === "event";
  /**
   * Surfaces that use the White-Glove-style protection presentation:
   * Standard Protection default + $50k / $100k rider ladder.
   */
  const isB2BDelivery = isB2BDeliveryQuoteServiceType(quote.service_type);
  const usesPremiumProtection =
    isWhiteGlove || isPremiumStandaloneItem || isEvent || isB2BDelivery;
  /**
   * White Glove sub-type chosen by the coordinator at quote time and stored in
   * factors_applied.white_glove_kind. "delivery" = item transport (the default,
   * and what legacy quotes fall back to); "service" = a move, in-home setup, or
   * other on-site white glove service. Drives copy/labels, not the flow.
   */
  const wgKind: "delivery" | "service" =
    (quote.factors_applied as Record<string, unknown> | null)
      ?.white_glove_kind === "service"
      ? "service"
      : "delivery";

  /**
   * Display-time floor of quote.truck_primary by move size. Engine-side
   * fix in /api/quotes/generate now floors at write-time, but quotes
   * already in the DB may still carry a stale truck_primary='sprinter'
   * on a 3BR+ from before the engine fix. Routing every InclusionsShowcase
   * + estate-experience consumer through this derived value means a
   * client viewing any old quote sees the correct truck size, never
   * the dangerous "Dedicated Sprinter van" on a 3BR.
   */
  const flooredTruckPrimary = ((): string | null => {
    if (!quote.truck_primary) return null;
    const key = String(quote.move_size ?? "").toLowerCase();
    const floor = TRUCK_FLOOR_BY_MOVE_SIZE[key];
    if (!floor) return quote.truck_primary;
    const floorIdx = TRUCK_SIZE_RANK.indexOf(floor as (typeof TRUCK_SIZE_RANK)[number]);
    const truckIdx = TRUCK_SIZE_RANK.indexOf(quote.truck_primary as (typeof TRUCK_SIZE_RANK)[number]);
    if (truckIdx === -1 || truckIdx < floorIdx) return floor;
    return quote.truck_primary;
  })();

  /**
   * Display-time floor of est_crew_size by move size. Same rationale as
   * the truck floor above, quotes generated before the crew-minimum
   * fix carry est_crew_size=3 on a 3BR, but operationally a 3BR move
   * needs 4 movers. Without this guard the client sees "3 professional
   * movers" on a quote whose engine recommendation has since been
   * corrected. Mirrors MOVER_MINIMUMS in crew-and-truck-minimums.ts.
   */
  const PACK_CREW_FLOOR_BY_MOVE_SIZE: Record<string, number> = {
    studio: 2,
    partial: 2,
    "1br": 2,
    "2br": 2,
    "3br": 3,
    "4br": 4,
    "5br_plus": 4,
  };
  // Per-tier crew. Single source of truth is getCrewForTier in
  // crew-and-truck-minimums.ts. Every surface (tier cards, "Your Move
  // Includes", PDFs, SMS/email) MUST route through it. Reading
  // tiers.<k>.includes[1] directly, or using the scalar est_crew_size across
  // all tiers, is what caused the recurring "all tiers show the same crew"
  // bug the engine was fixed to prevent.
  const crewForTier = (tierKey: string | null | undefined): number | null =>
    getCrewForTier(
      quote as Parameters<typeof getCrewForTier>[0],
      tierKey ?? null,
    );
  const flooredPackCrewSize = ((): number | null => {
    const key = String(quote.move_size ?? "").toLowerCase();
    const floor = PACK_CREW_FLOOR_BY_MOVE_SIZE[key];
    return typeof floor === "number" ? floor : null;
  })();
  const tiers = quote.tiers as Record<string, TierData> | null;
  // Lowest tier actually offered on this quote, for the "Your Move Includes"
  // base list before the client picks a tier. Essential-suppressed quotes
  // (4BR+, 5BR+, long distance) have no Essential, so fall back to Signature
  // (then Estate) instead of surfacing a package the client was never offered.
  const inclusionsBaseTier = tiers?.essential
    ? "essential"
    : tiers?.signature
      ? "signature"
      : tiers?.estate
        ? "estate"
        : "essential";
  // Office scope tiers (Essential/Signature/Priority). Flows through the SAME
  // tier-selection machinery as residential (selectedTier, basePrice, deposit),
  // but deposit stays a flat 30% and there is no residential premium shell.
  const isOfficeTiered =
    quote.service_type === "office_move" &&
    !!tiers &&
    !!(tiers.essential && tiers.signature && tiers.priority);

  const quoteForDisplay = useMemo(
    () => ({
      ...quote,
      from_address: abbreviateAddressRegions(
        formatAddressWithUnit(
          (quote as { from_unit?: string | null }).from_unit,
          quote.from_address,
        ) || "",
      ),
      to_address: abbreviateAddressRegions(
        formatAddressWithUnit(
          (quote as { to_unit?: string | null }).to_unit,
          quote.to_address,
        ) || "",
      ),
    }),
    [quote],
  );

  const b2bVerticalCodeNorm = useMemo(() => {
    const fa = quote.factors_applied as Record<string, unknown> | null;
    const c =
      typeof fa?.b2b_vertical_code === "string"
        ? fa.b2b_vertical_code.trim().toLowerCase()
        : null;
    return c;
  }, [quote.factors_applied]);
  const b2bVerticalDisplayName = useMemo(() => {
    const fa = quote.factors_applied as Record<string, unknown> | null;
    return typeof fa?.b2b_vertical_name === "string"
      ? fa.b2b_vertical_name
      : null;
  }, [quote.factors_applied]);
  const b2bPackageLeadIcon = b2bVerticalUsesPackageLeadIcon(
    b2bVerticalCodeNorm,
    b2bVerticalDisplayName,
  );
  const valuationJourneyCopy: "move" | "delivery" | "service" | "event" =
    quote.service_type === "white_glove"
      ? // White Glove can be a move OR a delivery, keep protection copy neutral.
        "service"
      : quote.service_type === "event"
        ? // Event logistics are weddings / galas / brand activations — "shipment"
          // reads too cold for these.
          "event"
        : isClientLogisticsDeliveryServiceType(quote.service_type)
          ? "delivery"
          : "move";

  const showCargoInsuranceTrust = quoteShowsCargoInsuranceTrust(
    quote.service_type,
  );

  const clientPickupRows = useMemo(() => {
    const fa = quote.factors_applied as Record<string, unknown> | null;
    return abbreviateLocationRows(
      pickupLocationsFromQuote(fa, quote.from_address, quote.from_access),
    );
  }, [quote.factors_applied, quote.from_address, quote.from_access]);

  const clientDropoffRows = useMemo(() => {
    const fa = quote.factors_applied as Record<string, unknown> | null;
    return abbreviateLocationRows(
      dropoffLocationsFromQuote(fa, quote.to_address, quote.to_access),
    );
  }, [quote.factors_applied, quote.to_address, quote.to_access]);

  const recommendedTierNorm = useMemo(() => {
    const r = (quote.recommended_tier ?? "signature")
      .toString()
      .toLowerCase()
      .trim();
    return r === "essential" || r === "signature" || r === "estate"
      ? r
      : "signature";
  }, [quote.recommended_tier]);

  const quoteBookingLocked = useMemo(
    () => isQuoteExpiredForBooking(quote),
    [quote],
  );

  /* ── State ── */
  const [selectedTier, setSelectedTier] = useState<string | null>(() => {
    const st = (quote as { selected_tier?: string | null }).selected_tier;
    if (st && String(st).trim()) return String(st).toLowerCase().trim();
    return null;
  });
  // Crew shown across "your plan" surfaces reflects the SELECTED tier, not the
  // recommended/base. Falls back to the recommended tier before the client picks.
  const flooredCrewSize = crewForTier(selectedTier ?? recommendedTierNorm);
  const [confirmed, setConfirmed] = useState(quote.status === "accepted");
  const [currentStep, setCurrentStep] = useState(1);
  /** Highest step the client has reached; never reduced on Back so sections below tiers stay mounted. */
  const [furthestStepReached, setFurthestStepReached] = useState(1);
  const [selectedAddons, setSelectedAddons] = useState<
    Map<string, AddonSelection>
  >(() => {
    // Seed the coordinator-preselected insurance rider (enhanced_insurance) as a
    // pre-checked LIVE add-on on residential local moves, so the client sees it
    // selected and can REMOVE it to drop the price. It is intentionally not baked
    // into basePrice (see generate/route.ts); every other admin add-on stays
    // baked and read-only in the "Included in your quote" block.
    const seed = new Map<string, AddonSelection>();
    if (quote.service_type !== "local_move") return seed;
    const raw = (quote as { selected_addons?: unknown }).selected_addons;
    if (!Array.isArray(raw)) return seed;
    for (const r of raw) {
      const row = (r ?? {}) as {
        slug?: unknown;
        addon_id?: unknown;
        tier_index?: unknown;
        quantity?: unknown;
        price?: unknown;
        subtotal?: unknown;
      };
      if (String(row.slug ?? "") !== "enhanced_insurance") continue;
      const addon =
        allAddons.find((a) => a.id === String(row.addon_id ?? "")) ??
        allAddons.find((a) => a.slug === "enhanced_insurance");
      if (!addon) continue;
      // The stored breakdown drops tier_index, so recover the coverage tier by
      // matching the stored price to the catalog tier (mirrors coordinatorInsurance).
      let tierIndex =
        typeof row.tier_index === "number" ? row.tier_index : 0;
      const storedPrice =
        typeof row.price === "number"
          ? row.price
          : typeof row.subtotal === "number"
            ? row.subtotal
            : null;
      if (storedPrice != null && Array.isArray(addon.tiers)) {
        const idx = addon.tiers.findIndex((t) => t.price === storedPrice);
        if (idx >= 0) tierIndex = idx;
      }
      seed.set(addon.id, {
        addon_id: addon.id,
        slug: addon.slug,
        quantity:
          typeof row.quantity === "number" && row.quantity > 0
            ? row.quantity
            : 1,
        tier_index: tierIndex,
      });
    }
    return seed;
  });
  const [signedName, setSignedName] = useState("");
  const [contractSigned, setContractSigned] = useState(false);
  const [booked, setBooked] = useState(quote.status === "accepted");
  const [paymentMoveId, setPaymentMoveId] = useState<string | null>(null);
  // Router for redirecting to the dedicated /confirmed page after deposit
  // payment succeeds. Avoids the quote page rendering tier-picker cards and
  // a "You're All Set!" banner simultaneously after booking.
  const router = useRouter();
  /** B2B delivery live tracking (absolute URL). Moves use SchedulingAlternativesCard + move_id instead. */
  const [deliveryTrackingUrl, setDeliveryTrackingUrl] = useState<string | null>(
    null,
  );
  const [invoiceConfirmLoading, setInvoiceConfirmLoading] = useState(false);
  const [invoiceConfirmError, setInvoiceConfirmError] = useState<string | null>(
    null,
  );
  /** Opt-in only; do not hydrate from `valuation_upgraded` (stale/coordinator flags caused false “upgrade added”). */
  const [valuationUpgradeSelected, setValuationUpgradeSelected] =
    useState(false);
  /** White Glove protection rider selection (id from WHITE_GLOVE_RIDERS) or null. */
  const [wgRiderId, setWgRiderId] = useState<string | null>(null);
  const prevSelectedTierRef = useRef<string | null>(null);
  // Fix #10: Hydrate declarations from quote.high_value_declarations so
  // they persist across page reloads (was React-state-only, invisible
  // to coordinator and lost on refresh).
  const [declarations, setDeclarations] = useState<HighValueDeclaration[]>(
    () => {
      const raw = (quote as { high_value_declarations?: unknown }).high_value_declarations;
      if (!Array.isArray(raw)) return [];
      const out: HighValueDeclaration[] = [];
      for (const r of raw) {
        const row = (r ?? {}) as {
          item_name?: unknown;
          declared_value?: unknown;
          fee?: unknown;
        };
        const name = String(row.item_name ?? "").trim();
        const v = Number(row.declared_value);
        const f = Number(row.fee);
        if (!name || !Number.isFinite(v) || v <= 0) continue;
        out.push({
          item_name: name,
          declared_value: v,
          fee: Number.isFinite(f) ? f : 0,
        });
      }
      return out;
    },
  );

  // Fix #10: Debounced persistence, when declarations change, POST the
  // full array to /api/quotes/[id]/declarations so the coordinator sees
  // them on the admin quote detail page. Skipped until first user edit
  // (declarationsDirtyRef) to avoid an empty write on every page load.
  const declarationsDirtyRef = useRef(false);
  useEffect(() => {
    if (!declarationsDirtyRef.current) return;
    if (!publicActionToken) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/quotes/${encodeURIComponent(quote.quote_id)}/declarations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: publicActionToken,
          declarations,
        }),
        signal: ctrl.signal,
      }).catch((err) => {
        if ((err as { name?: string })?.name === "AbortError") return;
        console.warn(
          "[quote-page] declarations persist failed",
          err instanceof Error ? err.message : err,
        );
      });
    }, 400); // debounce
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [declarations, publicActionToken, quote.quote_id]);

  // Referral code state
  const [referralCode, setReferralCode] = useState(
    typeof quote === "object" &&
      (quote as { referral_code?: string }).referral_code
      ? (quote as { referral_code?: string }).referral_code!
      : "",
  );
  const [referralVerified, setReferralVerified] = useState(false);
  const [referralMsg, setReferralMsg] = useState("");
  const [referralDiscount, setReferralDiscount] = useState(0);
  const [referralId, setReferralId] = useState<string | null>(
    (quote as { referral_id?: string }).referral_id ?? null,
  );

  const [showDeclineModal, setShowDeclineModal] = useState(false);
  const [showDeclineConfirmation, setShowDeclineConfirmation] = useState(false);
  const [declineReason, setDeclineReason] = useState("found_another");
  const [declineComment, setDeclineComment] = useState("");
  const [declineSubmitting, setDeclineSubmitting] = useState(false);
  const [declineFormError, setDeclineFormError] = useState<string | null>(null);

  const declineAuthToken = useMemo(
    () => (declineTokenFromUrl?.trim() || publicActionToken || "").trim(),
    [declineTokenFromUrl, publicActionToken],
  );

  const isEstateFlow = isResidential && selectedTier === "estate";
  const isSignatureFlow = isResidential && selectedTier === "signature";
  const residentialSolidCtaClass =
    "w-full max-w-md py-3.5 rounded-none border-0 text-[10px] font-bold uppercase tracking-[0.12em] text-white transition-opacity hover:opacity-90";
  /** Estate (wine) or Signature (green), colour shell only; Estate-only copy uses `isEstateFlow`. */
  const shellKind: PremiumShellKind = isWhiteGlove || isEvent
    ? "signature"
    : premiumShellKind(isResidential || isOfficeTiered, selectedTier);
  const premiumShell = shellKind !== "none";
  const darkInk = premiumShellInk(shellKind);
  const shellInk =
    darkInk ??
    ({
      primary: FOREST,
      body: FOREST_BODY,
      muted: FOREST_MUTED,
      secondary: FOREST_BODY,
      kicker: FOREST,
    } as const);
  const shellBorderTopClass = premiumShellSectionBorderClass(shellKind);
  const premiumCtaFill =
    shellKind === "wine"
      ? ESTATE_ROSE
      : shellKind === "signature"
        ? SIGNATURE_CTA
        : FOREST;
  const compactPremiumCtaClass =
    shellKind === "wine"
      ? estateCtaButtonClassCompact
      : shellKind === "signature"
        ? signatureCtaButtonClassCompact
        : residentialSolidCtaClass;
  /** Trust bar: 2+1 grid below sm; dividers tuned per shell */
  const trustBarTopLeftClass =
    shellKind === "wine"
      ? "min-w-0 border-b border-r border-[#66143D]/25 pb-4 pr-2 sm:border-0 sm:pb-0 sm:pr-0"
      : shellKind === "signature"
        ? "min-w-0 border-b border-r border-[#4A6B52]/30 pb-4 pr-2 sm:border-0 sm:pb-0 sm:pr-0"
        : "min-w-0 border-b border-r border-[#2C3E2D]/12 pb-4 pr-2 sm:border-0 sm:pb-0 sm:pr-0";
  const trustBarTopRightClass =
    shellKind === "wine"
      ? "min-w-0 border-b border-[#66143D]/25 pb-4 pl-2 sm:border-0 sm:pb-0 sm:pl-0"
      : shellKind === "signature"
        ? "min-w-0 border-b border-[#4A6B52]/30 pb-4 pl-2 sm:border-0 sm:pb-0 sm:pl-0"
        : "min-w-0 border-b border-[#2C3E2D]/12 pb-4 pl-2 sm:border-0 sm:pb-0 sm:pl-0";

  const verifyReferral = useCallback(async () => {
    if (!referralCode.trim()) return;
    try {
      // Pass moveSize so the verify endpoint can resolve the tier
      // (2BR+ = $100, Studio/1BR = $50) instead of returning a stale
      // default that mismatches what the engine ends up applying.
      const res = await fetch("/api/referrals/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: referralCode, moveSize: quote.move_size }),
      });
      const data = await res.json();
      if (data.valid) {
        setReferralVerified(true);
        setReferralId(data.referral_id);
        const amt = Number(data.discount) || 0;
        setReferralDiscount(amt);
        const tier = data.tier_label ? ` (${data.tier_label})` : "";
        setReferralMsg(
          `✓ Applied! $${amt} off${tier}, referred by ${data.referrer_name}.`,
        );
        // Persist referral_id on the quote
        await fetch(`/api/quotes/${quote.quote_id}/referral`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ referral_id: data.referral_id, token: publicActionToken }),
        }).catch(() => {});
      } else {
        setReferralVerified(false);
        setReferralMsg(data.error || "Invalid code");
      }
    } catch {
      setReferralMsg("Verification failed");
    }
  }, [referralCode, quote.move_size, quote.quote_id]);

  const handleQuoteDecline = useCallback(async () => {
    setDeclineFormError(null);
    if (!declineAuthToken) {
      setDeclineFormError(
        "This link is missing a security token. Open the quote from your email.",
      );
      return;
    }
    setDeclineSubmitting(true);
    try {
      const res = await fetch(
        `/api/quotes/${encodeURIComponent(quote.quote_id)}/decline`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            reason: declineReason,
            comment: declineComment,
            token: declineAuthToken,
          }),
        },
      );
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setDeclineFormError(
          data.error || "Something went wrong. Please try again.",
        );
        return;
      }
      setShowDeclineModal(false);
      setShowDeclineConfirmation(true);
    } finally {
      setDeclineSubmitting(false);
    }
  }, [declineAuthToken, quote.quote_id, declineReason, declineComment]);

  const contractRef = useRef<HTMLDivElement>(null);
  const comparisonRef = useRef<HTMLElement | null>(null);
  const tiersRef = useRef<HTMLElement>(null);
  const addonsRef = useRef<HTMLElement>(null);
  const protectionRef = useRef<HTMLElement>(null);
  const confirmRef = useRef<HTMLElement>(null);
  const paymentRef = useRef<HTMLElement>(null);
  const pageStartTime = useRef(Date.now());

  // Engagement is CLIENT-ONLY: it records only when the visitor arrived via the
  // emailed/texted link carrying the valid public_action_token. This drops
  // internal QA opens, blind id enumeration, and any tokenless load, so the
  // activity feed reflects the real client. The server re-checks the token too.
  const isClientTokenView =
    !!declineTokenFromUrl && declineTokenFromUrl === publicActionToken;

  const trackEngagement = useCallback(
    (event_type: string, event_data?: Record<string, unknown>) => {
      if (isAdminPreview) return;
      if (String(quote.status || "").toLowerCase() === "draft") return;
      if (!isClientTokenView) return;
      const elapsed = Math.round((Date.now() - pageStartTime.current) / 1000);
      const device =
        typeof window !== "undefined" && window.innerWidth < 768
          ? "mobile"
          : "desktop";
      fetch("/api/quotes/track", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          quote_id: quote.quote_id,
          event_type,
          event_data: event_data ?? {},
          session_duration_seconds: elapsed,
          device_type: device,
          token: declineTokenFromUrl,
        }),
        keepalive: true,
      }).catch(() => {});
    },
    [quote.quote_id, quote.status, isAdminPreview, isClientTokenView, declineTokenFromUrl],
  );

  const trackEvent = useCallback(
    (event_type: string, metadata?: Record<string, unknown>) => {
      if (isAdminPreview) return;
      if (String(quote.status || "").toLowerCase() === "draft") return;
      if (!isClientTokenView) return;
      fetch("/api/quotes/track", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          quote_id: quote.quote_id,
          event_type,
          metadata,
          token: declineTokenFromUrl,
        }),
        keepalive: true,
      }).catch(() => {});
    },
    [quote.quote_id, quote.status, isAdminPreview, isClientTokenView, declineTokenFromUrl],
  );

  // Track page view once on mount
  useEffect(() => {
    if (quote.status !== "accepted") {
      trackEvent("quote_viewed", {
        source: "client",
        service_type: quote.service_type,
      });
      trackEngagement("page_view", { service_type: quote.service_type });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (quote.status === "accepted" || booked) return;
    let maxScrollPct = 0;
    const onScroll = () => {
      const doc = document.documentElement;
      const h = doc.scrollHeight - doc.clientHeight;
      const pct =
        h > 0 ? Math.min(100, Math.round((doc.scrollTop / h) * 100)) : 0;
      maxScrollPct = Math.max(maxScrollPct, pct);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    const interval = window.setInterval(() => {
      const elapsed = Math.round((Date.now() - pageStartTime.current) / 1000);
      trackEngagement("engagement_ping", {
        scroll_pct: maxScrollPct,
        elapsed_seconds: elapsed,
      });
    }, 45_000);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.clearInterval(interval);
    };
  }, [quote.status, booked, trackEngagement]);

  useEffect(() => {
    if (openDeclineModalOnLoad && !booked) {
      setShowDeclineModal(true);
    }
  }, [openDeclineModalOnLoad, booked]);

  useEffect(() => {
    if (!openPaymentRetry) return;
    if (String(quote.status || "").toLowerCase() !== "payment_failed") return;
    setContractSigned(true);
    setCurrentStep(5);
    setFurthestStepReached(5);
    if (!selectedTier) {
      const rec = (quote as { recommended_tier?: string | null })
        .recommended_tier;
      if (rec && String(rec).trim()) {
        setSelectedTier(String(rec).toLowerCase().trim());
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one-shot deep link
  }, []);

  // Track page exit + abandonment
  useEffect(() => {
    const handleBeforeUnload = () => {
      trackEngagement("page_exit", {
        selected_tier: selectedTier,
        addons_selected: selectedAddons.size,
        contract_signed: contractSigned,
      });
      if (!booked) {
        trackEvent("quote_abandoned", {
          selected_tier: selectedTier,
          addons_selected: selectedAddons.size,
          contract_signed: contractSigned,
        });
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [
    booked,
    selectedTier,
    selectedAddons.size,
    contractSigned,
    trackEvent,
    trackEngagement,
  ]);

  // Track comparison section visibility
  useEffect(() => {
    const el = comparisonRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          trackEngagement("comparison_viewed");
          obs.disconnect();
        }
      },
      { threshold: 0.3 },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [trackEngagement]);

  // Track contract section visibility
  useEffect(() => {
    const el = contractRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          trackEngagement("contract_viewed");
          obs.disconnect();
        }
      },
      { threshold: 0.3 },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [trackEngagement]);

  /* ── Base price ── */
  const basePrice = useMemo(() => {
    if ((isResidential || isOfficeTiered) && selectedTier && tiers?.[selectedTier]) {
      return tiers[selectedTier].price;
    }
    return quote.custom_price ?? 0;
  }, [isResidential, isOfficeTiered, selectedTier, tiers, quote.custom_price]);

  /* ── Package label (for contract) ── */
  const packageLabel = useMemo(() => {
    if (isOfficeTiered && selectedTier)
      return (
        { essential: "Essential", signature: "Signature", priority: "Priority" }[
          selectedTier
        ] ?? "Office"
      );
    if (isResidential && selectedTier)
      return (
        residentialTierMeta[selectedTier]?.label ??
        getDisplayLabel(selectedTier, "tier")
      );
    return (
      SERVICE_LABEL[quote.service_type] ??
      getDisplayLabel(quote.service_type, "service_type") ??
      "Standard"
    );
  }, [isResidential, selectedTier, quote.service_type, residentialTierMeta]);

  /* ── Admin-selected add-ons baked into the quote price ──
     The engine bakes coordinator-selected add-ons INTO the tier price
     (basePrice = tiers[selectedTier].price), so they are shown read-only as
     "already included" and are removed from the interactive list below.
     Re-toggling them would double-charge: basePrice already includes them and
     addonTotal would add them again. Mirrors the White Glove
     coordinatorInsurance reflect-don't-recharge pattern. */
  const adminIncludedAddons = useMemo(() => {
    const raw = (quote as { selected_addons?: unknown }).selected_addons;
    if (!Array.isArray(raw)) return [];
    const out: {
      addon_id: string;
      slug: string;
      name: string;
      quantity: number;
      subtotal: number;
      /** Present on variant_matrix rows (currently TV mount) — drives the sub-line. */
      variant?: { size: string; type: string; mount_model?: string };
    }[] = [];
    for (const r of raw) {
      const row = (r ?? {}) as {
        addon_id?: unknown;
        slug?: unknown;
        name?: unknown;
        quantity?: unknown;
        subtotal?: unknown;
        price?: unknown;
        variant?: unknown;
      };
      const slug = String(row.slug ?? "").trim();
      // enhanced_insurance is reflected separately (coordinatorInsurance / WG).
      if (slug === "enhanced_insurance") continue;
      const id = String(row.addon_id ?? "").trim();
      if (!id && !slug) continue;
      // Saved payload is the raw selection shape ({slug, addon_id, quantity,
      // tier_index}) with no friendly name — resolve the display name from the
      // addon catalog, falling back to any stored name, then the slug.
      const catalog =
        allAddons.find((a) => a.id === id) ??
        allAddons.find((a) => a.slug === slug);
      const name =
        String(row.name ?? "").trim() ||
        catalog?.name ||
        slug ||
        "Add-on";
      const qty = Number(row.quantity);
      const sub = Number(row.subtotal ?? row.price);
      const variantRaw = row.variant as
        | { size?: unknown; type?: unknown; mount_model?: unknown }
        | null
        | undefined;
      const variant =
        variantRaw && typeof variantRaw.size === "string" && typeof variantRaw.type === "string"
          ? {
              size: variantRaw.size,
              type: variantRaw.type,
              mount_model:
                typeof variantRaw.mount_model === "string"
                  ? variantRaw.mount_model
                  : undefined,
            }
          : undefined;
      out.push({
        addon_id: id || (catalog?.id ?? ""),
        slug: slug || (catalog?.slug ?? ""),
        name,
        quantity: Number.isFinite(qty) && qty > 0 ? qty : 1,
        subtotal: Number.isFinite(sub) ? sub : 0,
        ...(variant ? { variant } : {}),
      });
    }
    return out;
  }, [quote, allAddons]);
  const adminIncludedAddonIds = useMemo(
    () => new Set(adminIncludedAddons.map((a) => a.addon_id).filter(Boolean)),
    [adminIncludedAddons],
  );

  /* ── Applicable add-ons (Estate hides items bundled in-package, see getVisibleAddons / addon-visibility) ── */
  const applicableAddons = useMemo(() => {
    const serviceOk = (a: (typeof allAddons)[number]) =>
      !a.applicable_service_types?.length ||
      a.applicable_service_types.includes(quote.service_type);
    // White Glove no longer offers the delivery-specific same-day / second-
    // attempt add-ons (they don't fit a premium move or in-home service).
    const WHITE_GLOVE_HIDDEN_ADDON_SLUGS = new Set([
      "same_day",
      "second_attempt",
    ]);
    const base = allAddons.filter(
      (a) =>
        serviceOk(a) &&
        // Hide add-ons the coordinator already baked into the price; they show
        // in the read-only "Included in your quote" block instead.
        !adminIncludedAddonIds.has(a.id) &&
        !(
          quote.service_type === "white_glove" &&
          WHITE_GLOVE_HIDDEN_ADDON_SLUGS.has(a.slug)
        ),
    );
    if (!selectedTier) return base;
    if (
      quote.service_type === "local_move" ||
      quote.service_type === "long_distance"
    ) {
      return getVisibleAddons(base, selectedTier);
    }
    return base.filter((a) => !a.excluded_tiers?.includes(selectedTier));
  }, [allAddons, selectedTier, quote.service_type, adminIncludedAddonIds]);

  /* ── Add-on helpers ── */
  const toggleAddon = useCallback(
    (addon: Addon) => {
      setSelectedAddons((prev) => {
        const next = new Map(prev);
        const toggled = next.has(addon.id);
        if (toggled) {
          next.delete(addon.id);
        } else {
          const tierIndex =
            addon.price_type === "tiered"
              ? tierIndexForMoveSize(
                  addon.tiers as { label?: string }[] | null | undefined,
                  quote.move_size,
                )
              : 0;
          const base: AddonSelection = {
            addon_id: addon.id,
            slug: addon.slug,
            quantity: 1,
            tier_index: tierIndex,
          };
          // TV mount is variant-driven — seed one placeholder TV so the
          // picker has a row to edit the moment the toggle flips on.
          if (addon.price_type === "variant_matrix") {
            base.variants = [{ size: "43-55", type: "fixed", quantity: 1 }];
          }
          next.set(addon.id, base);
        }
        trackEvent("addon_toggled", { addon: addon.slug, enabled: !toggled });
        trackEngagement("addon_toggled", {
          addon: addon.slug,
          action: toggled ? "off" : "on",
        });
        return next;
      });
    },
    [quote.move_size, trackEvent, trackEngagement],
  );

  const updateVariantRow = useCallback(
    (
      addonId: string,
      index: number,
      patch: Partial<{ size: string; type: string; quantity: number }>,
    ) => {
      setSelectedAddons((prev) => {
        const next = new Map(prev);
        const cur = next.get(addonId);
        if (!cur || !cur.variants) return prev;
        const nextVariants = cur.variants.map((v, i) =>
          i === index ? { ...v, ...patch } : v,
        );
        next.set(addonId, { ...cur, variants: nextVariants });
        return next;
      });
    },
    [],
  );

  const addVariantRow = useCallback((addonId: string) => {
    setSelectedAddons((prev) => {
      const next = new Map(prev);
      const cur = next.get(addonId);
      if (!cur) return prev;
      const variants = cur.variants ?? [];
      next.set(addonId, {
        ...cur,
        variants: [...variants, { size: "43-55", type: "fixed", quantity: 1 }],
      });
      return next;
    });
  }, []);

  const removeVariantRow = useCallback(
    (addonId: string, index: number) => {
      setSelectedAddons((prev) => {
        const next = new Map(prev);
        const cur = next.get(addonId);
        if (!cur || !cur.variants) return prev;
        const remaining = cur.variants.filter((_, i) => i !== index);
        if (remaining.length === 0) {
          next.delete(addonId);
        } else {
          next.set(addonId, { ...cur, variants: remaining });
        }
        return next;
      });
    },
    [],
  );

  /**
   * Server-shaped payload: variant_matrix entries expand into one row
   * per TV variant so the engine can price each independently. All other
   * selections pass through unchanged.
   */
  const selectedAddonsForPayload = useMemo(() => {
    return Array.from(selectedAddons.values()).flatMap((sel) => {
      if (!sel.variants || sel.variants.length === 0) {
        return [
          {
            addon_id: sel.addon_id,
            slug: sel.slug,
            quantity: sel.quantity,
            tier_index: sel.tier_index,
          },
        ];
      }
      return sel.variants.map((v) => ({
        addon_id: sel.addon_id,
        slug: sel.slug,
        quantity: v.quantity,
        tier_index: 0,
        variant: { size: v.size, type: v.type },
      }));
    });
  }, [selectedAddons]);

  const updateQty = useCallback(
    (id: string, qty: number) => {
      // Storage is capped at STORAGE_MAX_WEEKS so the client total can't exceed
      // what the engine charges (it clamps weeks server-side).
      const isStorage =
        allAddons.find((a) => a.id === id)?.slug === STORAGE_ADDON_SLUG;
      const max = isStorage ? STORAGE_MAX_WEEKS : Number.POSITIVE_INFINITY;
      setSelectedAddons((prev) => {
        const next = new Map(prev);
        const cur = next.get(id);
        if (cur)
          next.set(id, { ...cur, quantity: Math.min(max, Math.max(1, qty)) });
        return next;
      });
    },
    [allAddons],
  );

  const updateTierIdx = useCallback((id: string, idx: number) => {
    setSelectedAddons((prev) => {
      const next = new Map(prev);
      const cur = next.get(id);
      if (cur) next.set(id, { ...cur, tier_index: idx });
      return next;
    });
  }, []);

  /* ── Add-on total ── */
  const addonTotal = useMemo(() => {
    let sum = 0;
    for (const [id, sel] of selectedAddons) {
      const addon = allAddons.find((a) => a.id === id);
      if (!addon) continue;
      switch (addon.price_type) {
        case "flat":
          sum += addon.price;
          break;
        case "per_unit":
          sum += addon.price * (sel.quantity || 1);
          break;
        case "tiered":
          sum += addon.tiers?.[sel.tier_index ?? 0]?.price ?? 0;
          break;
        case "percent":
          sum += Math.round(
            basePrice * Math.min(Math.max(addon.percent_value ?? 0, 0), 1),
          );
          break;
        case "variant_matrix": {
          const cfg = addon.variant_config ?? null;
          for (const v of sel.variants ?? []) {
            const cell = lookupTVMountCell(
              cfg,
              v.size as import("@/lib/quotes/tv-mount-matrix").TVMountSizeBand,
              v.type as TVMountType,
            );
            if (cell) sum += cell.price * (v.quantity || 1);
          }
          break;
        }
      }
    }
    return sum;
  }, [selectedAddons, allAddons, basePrice]);

  /* ── Valuation costs ── */
  const INCLUDED_VALUATION: Record<string, string> = {
    essential: "released",
    signature: "enhanced",
    estate: "full_replacement",
    // Office Priority gets the same top-tier ($10k/item, $0 deductible,
    // full replacement) coverage as residential Estate. Oche flagged
    // 2026-06-29: "the priority gets the highest level of insurance.
    // the same as the estate tier".
    priority: "full_replacement",
  };
  const currentPackage =
    (isResidential || isOfficeTiered) && selectedTier ? selectedTier : "essential";
  const includedValuation = INCLUDED_VALUATION[currentPackage] ?? "released";

  const activeUpgrade = useMemo(() => {
    if (!valuationUpgradeSelected) return null;
    const toTier =
      currentPackage === "essential"
        ? "enhanced"
        : currentPackage === "signature"
          ? "full_replacement"
          : null;
    if (!toTier) return null;
    return findValuationUpgrade(valuationUpgrades, currentPackage, toTier);
  }, [valuationUpgradeSelected, valuationUpgrades, currentPackage]);

  const declarationFeeTotal = useMemo(
    () => declarations.reduce((sum, d) => sum + d.fee, 0),
    [declarations],
  );

  const wgRider = usesPremiumProtection
    ? (WHITE_GLOVE_RIDERS.find((r) => r.id === wgRiderId) ?? null)
    : null;

  /**
   * White Glove: the coordinator may select the Enhanced insurance rider at
   * quote time. Its price is already baked into custom_price (basePrice), so we
   * REFLECT it in Your Protection read-only (no extra valuationCost, no double
   * charge) and hide the client rider ladder when it's pre-set.
   */
  const coordinatorInsurance = useMemo(() => {
    if (!isWhiteGlove) return null;
    const sel = (
      quote as {
        selected_addons?: Array<{
          slug?: string;
          addon_id?: string;
          price?: number;
          tier_index?: number;
        }>;
      }
    ).selected_addons;
    if (!Array.isArray(sel)) return null;
    const ins = sel.find((s) => s.slug === "enhanced_insurance");
    if (!ins) return null;
    const addon = allAddons.find((a) => a.slug === "enhanced_insurance");
    let label = "Enhanced coverage";
    let price = typeof ins.price === "number" ? ins.price : 0;
    const tiers = addon?.tiers ?? null;
    if (tiers && tiers.length) {
      const tier =
        (typeof ins.tier_index === "number" ? tiers[ins.tier_index] : null) ??
        tiers.find((t) => t.price === price) ??
        tiers[0];
      if (tier) {
        label = tier.label;
        price = tier.price;
      }
    }
    const m = /up to/i.test(label) ? label.match(/\$([\d,]+)/) : null;
    const totalCoverage = m ? parseInt(m[1].replace(/,/g, ""), 10) : null;
    return { label, price, totalCoverage };
  }, [isWhiteGlove, quote, allAddons]);

  const valuationCost =
    (usesPremiumProtection
      ? (wgRider?.price ?? 0)
      : (activeUpgrade?.price ?? 0)) +
    declarationFeeTotal;

  /* ── Computed totals ── */
  const totalBeforeTax = basePrice + addonTotal + valuationCost;
  const referralDiscountAmt = referralVerified ? referralDiscount : 0;
  const tax = Math.round((totalBeforeTax - referralDiscountAmt) * TAX_RATE);
  const grandTotal = totalBeforeTax - referralDiscountAmt + tax;
  const paymentPolicy = useMemo(() => {
    const faEarly = quote.factors_applied as Record<string, unknown> | null;
    // Invoiced B2B skips card capture entirely at booking — its deposit
    // is $0 and the shared policy helper doesn't cover this admin-side
    // billing model, so handle it inline before delegating.
    if (isB2BInvoiceQuote(faEarly, quote.service_type)) {
      return {
        requiresFullPayment: false as const,
        amountAtBooking: 0,
        balanceAmount: grandTotal,
        reason: "b2b_invoice" as const,
      };
    }
    // Residential without a selected tier: prefer recommended, else
    // essential, else signature, else estate — so the page-level
    // deposit reads the same tier the operator recommends by default.
    // (Matches the pre-consolidation resolution order at lines 1497-1503
    // of the old useMemo; kept as the caller's responsibility since the
    // shared policy helper is service-agnostic on tier picking.)
    let effectiveTier: string | null | undefined = selectedTier ?? null;
    if (isResidential && !effectiveTier) {
      const tiers = quote.tiers as
        | Record<string, { price?: number | null } | null>
        | null
        | undefined;
      effectiveTier =
        (quote.recommended_tier && tiers?.[quote.recommended_tier]
          ? quote.recommended_tier
          : null) ||
        (tiers?.essential ? "essential" : null) ||
        (tiers?.signature ? "signature" : null) ||
        (tiers?.estate ? "estate" : null);
    }
    return resolvePaymentPolicy({
      service_type: quote.service_type,
      totalWithTax: grandTotal,
      move_date: quote.move_date,
      selected_tier: effectiveTier,
      recommended_tier: quote.recommended_tier,
    });
  }, [
    isResidential,
    selectedTier,
    quote.service_type,
    quote.factors_applied,
    quote.move_date,
    quote.recommended_tier,
    quote.tiers,
    grandTotal,
  ]);
  const deposit = paymentPolicy.amountAtBooking;

  /* ── Booking amount + full-payment gate ──
     Sourced from resolvePaymentPolicy above. That helper folds all
     three triggers (service-type policy, 48h window, small-job rule)
     into one decision so the UI, the server route, and every admin
     surface can never disagree at the boundary. See
     src/lib/payments/policy.ts for the precedence. */
  const bookingRequiresFullPayment = paymentPolicy.requiresFullPayment;
  const bookingAmount = paymentPolicy.amountAtBooking;

  /* ── Contract data for ContractSign component ── */
  const contractAddonsList = useMemo((): ContractAddon[] => {
    const list: ContractAddon[] = [];
    for (const [id, sel] of selectedAddons) {
      const addon = allAddons.find((a) => a.id === id);
      if (!addon) continue;
      // variant_matrix add-ons expand into one contract line per TV so
      // each row shows its own size/type/model on the signed contract.
      if (addon.price_type === "variant_matrix") {
        const cfg = addon.variant_config ?? null;
        const typeLabelMap: Record<string, string> = {
          fixed: "Fixed",
          tilt: "Tilting",
          full_motion: "Full motion",
        };
        for (const v of sel.variants ?? []) {
          const cell = lookupTVMountCell(
            cfg,
            v.size as import("@/lib/quotes/tv-mount-matrix").TVMountSizeBand,
            v.type as TVMountType,
          );
          if (!cell) continue;
          const sizeDisplay = v.size.replace("-", "-") + '"';
          // Operator directive: never render the mount type ("full motion",
          // "fixed", "tilt"), the bracket brand, or the model number on any
          // customer-facing surface. Show size + quantity only.
          void typeLabelMap;
          const label = `${addon.name} (${sizeDisplay})`;
          list.push({
            name: label,
            price: cell.price * (v.quantity || 1),
            quantity: v.quantity || 1,
          });
        }
        continue;
      }
      let cost = 0;
      switch (addon.price_type) {
        case "flat":
          cost = addon.price;
          break;
        case "per_unit":
          cost = addon.price * (sel.quantity || 1);
          break;
        case "tiered":
          cost = addon.tiers?.[sel.tier_index ?? 0]?.price ?? 0;
          break;
        case "percent":
          cost = Math.round(
            basePrice * Math.min(Math.max(addon.percent_value ?? 0, 0), 1),
          );
          break;
      }
      const displayName =
        selectedTier === "estate"
          ? estateAddonDisplayName(addon.slug, addon.name)
          : addon.name;
      list.push({
        name: displayName,
        price: cost,
        quantity: sel.quantity ?? 1,
      });
    }
    return list;
  }, [selectedAddons, allAddons, basePrice, selectedTier]);

  const contractData = useMemo((): ContractQuoteData => {
    const fa = quote.factors_applied as Record<string, unknown> | null;
    const isEvMulti =
      quote.service_type === "event" &&
      fa?.event_mode === "multi" &&
      Array.isArray(fa.event_legs);
    const fmtLeg = (d: string | null | undefined) =>
      !d
        ? "-"
        : new Date(d + "T00:00:00").toLocaleDateString("en-CA", {
            month: "short",
            day: "numeric",
          });
    const eventLegs =
      isEvMulti && fa
        ? (fa.event_legs as Array<Record<string, unknown>>).map((leg, idx) => ({
            label: String(leg.label ?? `Event ${idx + 1}`),
            fromAddress: abbreviateAddressRegions(
              String(leg.from_address ?? quote.from_address ?? ""),
            ),
            toAddress: abbreviateAddressRegions(String(leg.to_address ?? "")),
            deliveryDate: fmtLeg(leg.delivery_date as string),
            returnDate: fmtLeg(leg.return_date as string),
          }))
        : undefined;

    const fromTrim = (quoteForDisplay.from_address ?? "").trim();
    const toAddr = quoteForDisplay.to_address ?? "";
    const binRentalSchedule =
      quote.service_type === "bin_rental"
        ? {
            deliveryDate: (fa?.bin_drop_off_date as string | null) ?? null,
            deliveryAddress: abbreviateAddressRegions(toAddr),
            moveDate: (fa?.bin_move_date as string | null) ?? null,
            pickupDate: (fa?.bin_pickup_date as string | null) ?? null,
            pickupAddress: abbreviateAddressRegions(
              fromTrim && fromTrim !== toAddr.trim() ? fromTrim : toAddr,
            ),
            cycleDays:
              typeof fa?.bin_rental_cycle_days === "number"
                ? fa.bin_rental_cycle_days
                : 12,
          }
        : undefined;

    return {
      quoteId: quote.quote_id,
      serviceType: quote.service_type,
      whiteGloveKind: wgKind,
      residentialTier:
        (isResidential || isOfficeTiered) && selectedTier ? selectedTier : null,
      packageLabel,
      fromAddress: quoteForDisplay.from_address,
      toAddress: quoteForDisplay.to_address,
      fromAccess: quote.from_access,
      toAccess: quote.to_access,
      moveDate: quote.move_date,
      preferredTime: quote.preferred_time ?? null,
      arrivalTimeWindow: quoteArrivalTimeWindowLabel(quote),
      moveSize: quote.move_size,
      distanceKm: quote.distance_km,
      driveTimeMin: quote.drive_time_min,
      basePrice,
      addons: contractAddonsList,
      addonTotal,
      totalBeforeTax,
      tax,
      grandTotal,
      deposit,
      eventLegs,
      binRentalSchedule,
      ...(clientPickupRows.length > 1
        ? {
            pickupStops: clientPickupRows.map((r) => ({
              address: r.address,
              accessLine: accessLabel(r.access),
            })),
          }
        : {}),
      ...(clientDropoffRows.length > 1
        ? {
            dropoffStops: clientDropoffRows.map((r) => ({
              address: r.address,
              accessLine: accessLabel(r.access),
            })),
          }
        : {}),
      ...(quote.service_type === "b2b_oneoff" ||
      quote.service_type === "b2b_delivery"
        ? (() => {
            const fa = quote.factors_applied as Record<string, unknown> | null;
            const termsRaw = String(fa?.b2b_invoice_terms || "").trim();
            const termsLabel =
              termsRaw === "net_15"
                ? "Net 15"
                : termsRaw === "net_30"
                  ? "Net 30"
                  : "Due on completion";
            const depAmt =
              typeof (quote as { deposit_amount?: number | null })
                .deposit_amount === "number"
                ? ((quote as { deposit_amount?: number | null })
                    .deposit_amount as number)
                : 0;
            return {
              b2bNet30Invoice: fa?.b2b_payment_method === "invoice",
              invoiceTermsLabel: termsLabel,
              // Commercial deposit that holds dates / is credited to the final
              // invoice (billed, not card-captured). Distinct from `deposit`
              // (amount at booking = 0 for invoice B2B).
              invoiceDepositAmount: depAmt > 0 ? depAmt : 0,
            };
          })()
        : {}),
    };
  }, [
    isResidential,
    selectedTier,
    quote.quote_id,
    quote.service_type,
    quote.factors_applied,
    quote.from_address,
    quoteForDisplay.from_address,
    quoteForDisplay.to_address,
    quote.from_access,
    quote.to_access,
    quote.move_date,
    quote.preferred_time,
    quote.arrival_window,
    quote.move_size,
    quote.distance_km,
    quote.drive_time_min,
    packageLabel,
    basePrice,
    contractAddonsList,
    addonTotal,
    totalBeforeTax,
    tax,
    grandTotal,
    deposit,
    clientPickupRows,
    clientDropoffRows,
  ]);

  /* ── Handlers ── */
  /** Eased scroll (~1s), reads better than instant jump when advancing steps. */
  const smoothScrollToRef = useCallback(
    (
      ref: React.RefObject<HTMLElement | null>,
      options?: { delayMs?: number; durationMs?: number; offsetPx?: number },
    ) => {
      const delayMs = options?.delayMs ?? 90;
      const durationMs = options?.durationMs ?? 480;
      const offsetPx = options?.offsetPx ?? 80;
      window.setTimeout(() => {
        const el = ref.current;
        if (!el || typeof window === "undefined") return;
        const startY = window.scrollY;
        const rect = el.getBoundingClientRect();
        const rawTarget = startY + rect.top - offsetPx;
        const maxY = Math.max(
          0,
          document.documentElement.scrollHeight - window.innerHeight,
        );
        const targetY = Math.min(Math.max(0, rawTarget), maxY);
        const distance = targetY - startY;
        if (Math.abs(distance) < 2) return;
        const t0 = performance.now();
        const easeInOutCubic = (t: number) =>
          t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        const step = (now: number) => {
          const elapsed = now - t0;
          const t = Math.min(1, elapsed / durationMs);
          window.scrollTo(0, startY + distance * easeInOutCubic(t));
          if (t < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }, delayMs);
    },
    [],
  );

  const scrollToSection = useCallback(
    (
      ref: React.RefObject<HTMLElement | null>,
      opts?: { delayMs?: number; durationMs?: number; offsetPx?: number },
    ) => {
      smoothScrollToRef(ref, opts);
    },
    [smoothScrollToRef],
  );

  const scrollToContract = useCallback(
    (opts?: { delayMs?: number; durationMs?: number; offsetPx?: number }) => {
      smoothScrollToRef(contractRef, {
        delayMs: opts?.delayMs ?? 120,
        durationMs: opts?.durationMs ?? 480,
        offsetPx: opts?.offsetPx ?? 80,
      });
    },
    [smoothScrollToRef],
  );

  /** Non-residential + fallback: ease to “Your move included” first, then agreement (bin rental skips comparison). */
  const scrollToComparisonThenContract = useCallback(() => {
    window.setTimeout(() => {
      if (comparisonRef.current) {
        const legMs = 480;
        scrollToSection(comparisonRef, {
          delayMs: 0,
          durationMs: legMs,
          offsetPx: 80,
        });
        window.setTimeout(() => {
          scrollToContract({ delayMs: 0, durationMs: legMs, offsetPx: 80 });
        }, legMs + 60);
      } else {
        scrollToContract();
      }
    }, 120);
  }, [scrollToContract, scrollToSection]);

  const handleSelectTier = useCallback(
    (tierKey: string) => {
      if (prevSelectedTierRef.current !== tierKey) {
        setValuationUpgradeSelected(false);
        setDeclarations([]);
        prevSelectedTierRef.current = tierKey;
      }
      setSelectedTier(tierKey);
      setConfirmed(true);
      setSelectedAddons((prev) => {
        const next = new Map(prev);
        for (const [id] of next) {
          const addon = allAddons.find((a) => a.id === id);
          if (addon?.excluded_tiers?.includes(tierKey)) next.delete(id);
          if (addon && isAddonHiddenForTier(addon.slug, tierKey))
            next.delete(id);
        }
        return next;
      });
      trackEvent("tier_selected", { tier: tierKey });
      trackEngagement("tier_clicked", { tier: tierKey });
      if (isResidential) {
        const base = allAddons.filter(
          (a) =>
            !a.applicable_service_types?.length ||
            a.applicable_service_types.includes(quote.service_type),
        );
        const visible =
          quote.service_type === "local_move" ||
          quote.service_type === "long_distance"
            ? getVisibleAddons(base, tierKey)
            : base.filter((a) => !a.excluded_tiers?.includes(tierKey));
        const hasAddons = visible.length > 0 || tierKey === "estate";
        const nextStep = hasAddons ? 2 : 3;
        setCurrentStep(nextStep);
        setFurthestStepReached((s) => Math.max(s, nextStep));
        // Land on “Your move included” (inclusions / Estate experience) first, not add-ons.
        const tierScrollMs = 480;
        scrollToSection(comparisonRef, {
          delayMs: 160,
          durationMs: tierScrollMs,
          offsetPx: 80,
        });
        if (nextStep === 3) {
          window.setTimeout(() => {
            scrollToSection(protectionRef, {
              delayMs: 0,
              durationMs: tierScrollMs,
              offsetPx: 80,
            });
          }, tierScrollMs + 80);
        }
      } else {
        scrollToComparisonThenContract();
      }
    },
    [
      allAddons,
      isResidential,
      quote.service_type,
      scrollToComparisonThenContract,
      scrollToSection,
      trackEvent,
      trackEngagement,
    ],
  );

  // Sync currentStep when addons section is skipped (no applicable addons)
  useEffect(() => {
    if (
      isResidential &&
      selectedTier &&
      currentStep === 2 &&
      applicableAddons.length === 0
    ) {
      setCurrentStep(3);
      setFurthestStepReached((s) => Math.max(s, 3));
    }
  }, [isResidential, selectedTier, currentStep, applicableAddons.length]);

  const handleAddonsComplete = useCallback(() => {
    setCurrentStep(3);
    setFurthestStepReached((s) => Math.max(s, 3));
    scrollToSection(protectionRef);
  }, [scrollToSection]);

  const handleProtectionComplete = useCallback(() => {
    setCurrentStep(4);
    setFurthestStepReached((s) => Math.max(s, 4));
    scrollToSection(confirmRef);
  }, [scrollToSection]);

  const handleConfirmComplete = useCallback(() => {
    setCurrentStep(5);
    setFurthestStepReached((s) => Math.max(s, 5));
    scrollToSection(paymentRef);
  }, [scrollToSection]);

  /** Progressive sections stay in the DOM after Back so scrolling down still shows Customize → Book + Continue. */
  const residentialSectionAtLeast = useCallback(
    (step: number) =>
      isResidential &&
      selectedTier != null &&
      (currentStep >= step || furthestStepReached >= step),
    [isResidential, selectedTier, currentStep, furthestStepReached],
  );

  const handleStepClick = useCallback(
    (stepNum: number) => {
      if (!isResidential || stepNum > currentStep) return;
      // When no addons, step 2 (Customize) is skipped, treat as step 3
      const effectiveStep =
        stepNum === 2 && applicableAddons.length === 0 ? 3 : stepNum;
      setCurrentStep(effectiveStep);
      const refs: React.RefObject<HTMLElement | null>[] = [
        tiersRef,
        addonsRef,
        protectionRef,
        confirmRef,
        paymentRef,
      ];
      const ref = refs[effectiveStep - 1];
      if (ref) scrollToSection(ref);
    },
    [currentStep, isResidential, applicableAddons.length, scrollToSection],
  );

  const getBackStep = useCallback(() => {
    if (currentStep === 2) return 1;
    if (currentStep === 3) return applicableAddons.length > 0 ? 2 : 1;
    if (currentStep === 4) return 3;
    // Step 5 (Book): earlier sections stay mounted with `currentStep >= n`, so their
    // "← Back" controls must still navigate, previously getBackStep was null and did nothing.
    if (currentStep === 5) return 4;
    return null;
  }, [currentStep, applicableAddons.length]);

  const handleBack = useCallback(() => {
    const backStep = getBackStep();
    if (backStep) handleStepClick(backStep);
  }, [getBackStep, handleStepClick]);

  const handleConfirm = useCallback(() => {
    setSelectedTier("custom");
    setConfirmed(true);
    scrollToComparisonThenContract();
  }, [scrollToComparisonThenContract]);

  const handleB2bPayInFull = useCallback(() => {
    if (!confirmed) {
      handleConfirm();
      return;
    }
    if (!contractSigned && contractRef.current) {
      contractRef.current.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
      return;
    }
    if (paymentRef.current) {
      paymentRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [confirmed, contractSigned, handleConfirm]);

  const isConfirmed = confirmed && selectedTier != null;

  /* ── White Glove flow ribbon (Includes → Review → Protect → Reserve) ── */
  const WG_STEPS = useMemo(
    () => [
      { key: "includes", label: "Includes" },
      { key: "review", label: "Review" },
      { key: "protect", label: "Protect" },
      { key: "reserve", label: "Reserve" },
    ],
    [],
  );
  const wgCurrentStep = booked
    ? 4
    : contractSigned
      ? 4
      : confirmed
        ? 3
        : 1;
  const handleWgStepClick = useCallback(
    (stepNum: number) => {
      const refs: React.RefObject<HTMLElement | null>[] = [
        comparisonRef,
        comparisonRef,
        protectionRef,
        paymentRef,
      ];
      const ref = refs[stepNum - 1];
      if (ref?.current)
        ref.current.scrollIntoView({ behavior: "smooth", block: "start" });
    },
    [],
  );

  const factorsApplied = useMemo(
    () => (quote.factors_applied ?? null) as Record<string, unknown> | null,
    [quote.factors_applied],
  );

  const moveProjectQuoteBreakdown =
    useMemo((): ProjectQuoteBreakdown | null => {
      const raw = factorsApplied?.project_quote_breakdown;
      if (!raw || typeof raw !== "object") return null;
      return raw as ProjectQuoteBreakdown;
    }, [factorsApplied]);

  /** Truck surcharge is included in the total; never show as a priced line to clients. */
  const truckBreakdownClientNote = useMemo(() => null as string | null, []);

  // For service_type === "single_item", the same quote shape covers two
  // jobs: small residential moves and commercial point-to-point deliveries.
  // Detection here drives whether we render the commercial-flavored
  // InclusionsShowcase (which uses LOGISTICS_INCLUSION_FEATURES + "Your
  // Delivery Includes" copy), for residential, we suppress that block and
  // let SingleItemLayout's own "What's Included" section speak for itself.
  const singleItemMode = useMemo(() => {
    if (quote.service_type !== "single_item") return null;
    return detectSingleItemMode({
      from_access: quote.from_access as string | null | undefined,
      to_access: quote.to_access as string | null | undefined,
      walkthrough_notes: (quote as unknown as { walkthrough_notes?: string | null })
        .walkthrough_notes,
      booking_notes: (quote as unknown as { booking_notes?: string | null })
        .booking_notes,
      quote_items: (quote as unknown as { quote_items?: unknown }).quote_items,
      scalars: {
        item_description: factorsApplied?.item_description as string | null | undefined,
        item_category: factorsApplied?.item_category as string | null | undefined,
        item_weight_class: factorsApplied?.weight_class as string | null | undefined,
        assembly_needed: factorsApplied?.assembly as string | null | undefined,
        stair_carry: factorsApplied?.stair_carry as boolean | null | undefined,
        stair_flights: factorsApplied?.stair_flights as number | null | undefined,
        number_of_items: factorsApplied?.single_item_quantity as number | null | undefined,
      },
    });
  }, [quote, factorsApplied]);

  const b2bInvoiceBooking = useMemo(
    () => isB2BInvoiceQuote(factorsApplied, quote.service_type),
    [quote.service_type, factorsApplied],
  );
  // Invoice terms as chosen at quote-create (net_15 / net_30 / on_completion).
  // Copy below used to hardcode "Net 30", so a net-15 quote told the client the
  // wrong terms.
  const b2bInvoiceTermsRaw = String(factorsApplied?.b2b_invoice_terms || "").trim();
  const b2bInvoiceTermsDays =
    b2bInvoiceTermsRaw === "net_15" ? 15 : b2bInvoiceTermsRaw === "net_30" ? 30 : null;
  const b2bInvoiceTermsLabel = b2bInvoiceTermsDays ? `Net ${b2bInvoiceTermsDays}` : "Due on completion";

  const binRentalBooking = quote.service_type === "bin_rental";

  const handleB2bInvoiceConfirm = useCallback(async () => {
    setInvoiceConfirmError(null);
    setInvoiceConfirmLoading(true);
    try {
      const res = await fetch("/api/quotes/accept-b2b-invoice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          quoteId: quote.quote_id,
          clientName: signedName,
          clientEmail: contactEmail ?? "",
          selectedTier: selectedTier ?? "custom",
          selectedAddons: selectedAddonsForPayload,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        tracking_url?: string | null;
      };
      if (!res.ok) {
        setInvoiceConfirmError(data.error ?? "Could not confirm booking");
        return;
      }
      const tu =
        typeof data.tracking_url === "string" ? data.tracking_url.trim() : "";
      if (tu) {
        setDeliveryTrackingUrl(
          tu.startsWith("http")
            ? tu
            : `${typeof window !== "undefined" ? window.location.origin : ""}${tu.startsWith("/") ? tu : `/${tu}`}`,
        );
      }
      setBooked(true);
    } catch {
      setInvoiceConfirmError("Something went wrong. Please try again.");
    } finally {
      setInvoiceConfirmLoading(false);
    }
  }, [quote.quote_id, signedName, contactEmail, selectedTier, selectedAddonsForPayload]);

  /* ── Hero config ── */
  const hero = useMemo(() => {
    const fa = quote.factors_applied as Record<string, unknown> | null;
    if (fa?.specialty_b2b_transport === true) {
      return {
        headline: "Your Specialty Transport Quote",
        subtitle:
          "Custom one-off logistics with coordinator-built pricing. Review scope and confirm to secure your date.",
      };
    }
    // Single-item context-aware hero: residential moves see "Your Move
    // Quote", commercial deliveries see "Your Delivery Quote". Detection
    // uses access types + per-line signals, see single-item-copy.ts.
    if (quote.service_type === "single_item") {
      const copy = getSingleItemQuoteCopy({
        from_access: quote.from_access as string | null | undefined,
        to_access: quote.to_access as string | null | undefined,
        walkthrough_notes: (quote as unknown as { walkthrough_notes?: string | null }).walkthrough_notes,
        booking_notes: (quote as unknown as { booking_notes?: string | null }).booking_notes,
        quote_items: (quote as unknown as { quote_items?: unknown }).quote_items,
        scalars: {
          item_description: fa?.item_description as string | null | undefined,
          item_category: fa?.item_category as string | null | undefined,
          item_weight_class: fa?.weight_class as string | null | undefined,
          assembly_needed: fa?.assembly as string | null | undefined,
          stair_carry: fa?.stair_carry as boolean | null | undefined,
          stair_flights: fa?.stair_flights as number | null | undefined,
          number_of_items: fa?.single_item_quantity as number | null | undefined,
        },
      });
      return { headline: copy.pageTitle, subtitle: copy.pageSubtitle };
    }
    if (quote.service_type === "white_glove") {
      return wgKind === "service"
        ? {
            headline: "Your White Glove Service Quote",
            subtitle:
              "Premium white glove service, tailored to your move, setup, or project from start to finish.",
          }
        : {
            headline: "Your White Glove Delivery Quote",
            subtitle:
              "Premium handling and full protection for your items, from pickup to placement.",
          };
    }
    const base = HERO_CONFIG[quote.service_type] ?? HERO_CONFIG.local_move;
    if (isB2BDeliveryQuoteServiceType(quote.service_type)) {
      const code =
        typeof fa?.b2b_vertical_code === "string" ? fa.b2b_vertical_code : null;
      const handling =
        typeof fa?.b2b_handling_type === "string" && fa.b2b_handling_type.trim()
          ? fa.b2b_handling_type
          : undefined;
      return getB2BQuoteHero(code, handling);
    }
    return base;
  }, [quote]);
  // Long-distance shows a delivery WINDOW (pickup → arrival) instead of a single
  // date, spanning the transit nights the engine computed.
  const ldDeliveryWindow = (() => {
    if (quote.service_type !== "long_distance" || !quote.move_date) return null;
    const fa = quote.factors_applied as Record<string, unknown> | null;
    const nights = Number(
      (fa?.ld_transit as Record<string, unknown> | undefined)?.nights ?? 0,
    );
    const spanDays = Math.max(1, nights);
    try {
      const start = new Date(`${quote.move_date}T12:00:00`);
      const end = new Date(start.getTime() + spanDays * 86_400_000);
      return `${formatMoveDate(quote.move_date)}, ${formatMoveDate(
        end.toISOString().slice(0, 10),
      )}`;
    } catch {
      return null;
    }
  })();
  const dateLabel =
    quote.service_type === "long_distance"
      ? "Delivery Window"
      : quote.service_type === "white_glove"
      ? wgKind === "service"
        ? "Service Date"
        : "Delivery Date"
      : quote.service_type === "single_item" ||
          quote.service_type === "b2b_oneoff" ||
          quote.service_type === "b2b_delivery"
        ? "Delivery Date"
        : quote.service_type === "office_move"
          ? "Relocation Date"
          : quote.service_type === "event"
            ? "Event Date"
            : "Move Date";

  /* ── Expiry check ── */
  const expiringSoon = useMemo(() => {
    if (!quote.expires_at || booked) return false;
    const hoursLeft =
      (new Date(quote.expires_at).getTime() - Date.now()) / 3_600_000;
    return hoursLeft > 0 && hoursLeft <= 48;
  }, [quote.expires_at, booked]);

  const expiryDateStr = useMemo(() => {
    if (!quote.expires_at) return "";
    return new Date(quote.expires_at).toLocaleDateString("en-CA", {
      weekday: "long",
      month: "long",
      day: "numeric",
    });
  }, [quote.expires_at]);

  const declineFooterBorder =
    premiumShell && shellKind === "wine"
      ? "rgba(255,255,255,0.14)"
      : premiumShell && shellKind === "signature"
        ? "rgba(244,250,245,0.2)"
        : "rgba(44,62,45,0.12)";

  const showDeclineHint =
    !booked &&
    !showDeclineConfirmation &&
    (quote.status === "sent" || quote.status === "viewed");

  /**
   * For non-residential services whose layout embeds its own Investment
   * Summary + confirm CTA, the "Your Protection" card renders INSIDE the
   * layout (via protectionSlot) just above the price card so the client
   * sees coverage next to the number, not below the CTA. Residential and
   * services without an inline price card still fall through to outer
   * Section 3.
   */
  const layoutOwnsProtection =
    !isResidential &&
    !booked &&
    quote.service_type !== "bin_rental" &&
    (quote.service_type === "long_distance" ||
      quote.service_type === "white_glove" ||
      quote.service_type === "event" ||
      quote.service_type === "single_item" ||
      quote.service_type === "specialty" ||
      quote.service_type === "labour_only" ||
      quote.service_type === "b2b_oneoff" ||
      quote.service_type === "b2b_delivery");

  const protectionCardNode = (
    <ValuationProtectionCard
      includedValuation={includedValuation}
      currentPackage={currentPackage}
      valuationTiers={valuationTiers}
      valuationUpgrades={valuationUpgrades}
      upgradeSelected={
        usesPremiumProtection
          ? wgRiderId != null || coordinatorInsurance != null
          : valuationUpgradeSelected
      }
      onToggleUpgrade={() => setValuationUpgradeSelected((p) => !p)}
      whiteGloveRiders={usesPremiumProtection ? WHITE_GLOVE_RIDERS : null}
      selectedRiderId={wgRiderId}
      onSelectRider={setWgRiderId}
      coordinatorInsurance={coordinatorInsurance}
      declarations={declarations}
      onAddDeclaration={(d) => {
        declarationsDirtyRef.current = true;
        setDeclarations((prev) => [...prev, d]);
      }}
      onRemoveDeclaration={(idx) => {
        declarationsDirtyRef.current = true;
        setDeclarations((prev) => prev.filter((_, i) => i !== idx));
      }}
      journeyCopy={valuationJourneyCopy}
      premiumShellKind={shellKind}
      heading={isB2BDelivery ? "Yugo Asset Protection" : "Your Protection"}
    />
  );

  const protectionSlotForLayout = layoutOwnsProtection ? (
    <section ref={protectionRef} className="scroll-mt-6 mb-8">
      {protectionCardNode}
    </section>
  ) : null;

  /* ══════════════════════════════════════════════
     RENDER
     ══════════════════════════════════════════════ */
  return (
    <div
      className={`min-h-screen w-full min-w-0 transition-all duration-700 ${
        premiumShell
          ? shellKind === "wine"
            ? "bg-[#2B0416] text-[#F9EDE4]"
            : "bg-[#15261A] text-[#F4FAF5]"
          : ""
      }`}
      style={{ backgroundColor: premiumShell ? undefined : CREAM }}
      data-theme="light"
    >
      {expiringSoon && !showDeclineConfirmation && (
        <div
          className="sticky top-0 z-50 box-border w-screen max-w-[100vw] ml-[calc(50%-50vw)] px-4 py-2.5 text-center text-[12px] sm:text-[13px] font-medium tracking-[0.02em] leading-snug"
          style={{
            backgroundColor: "rgba(244, 250, 245, 0.95)",
            color: FOREST,
            borderBottom: "1px solid rgba(44, 62, 45, 0.12)",
          }}
        >
          This quote expires on {expiryDateStr}. Book now to secure your rate.
        </div>
      )}
      {showDeclineConfirmation && (
        <div
          className="sticky top-0 z-50 box-border w-screen max-w-[100vw] ml-[calc(50%-50vw)] px-4 py-3 text-center text-[12px] sm:text-[13px] font-medium tracking-[0.02em] leading-snug"
          style={{
            backgroundColor: "rgba(244, 250, 245, 0.97)",
            color: FOREST,
            borderBottom: "1px solid rgba(44, 62, 45, 0.12)",
          }}
        >
          <p className="font-hero text-[15px] sm:text-[16px] font-semibold mb-1">
            Thanks for letting us know.
          </p>
          <p className="max-w-lg mx-auto leading-relaxed">
            We&apos;ve stopped follow-up emails. If your plans change, this
            quote is still valid until{" "}
            {expiryDateStr || expiresValue(quote.expires_at)}.
          </p>
        </div>
      )}
      {/* ═══ HERO, deep wine (#2B0416) for all flows; headline + meta live in this block ═══ */}
      <header
        className="relative overflow-hidden text-[#F9EDE4]"
        style={{
          backgroundColor:
            shellKind === "signature" ? SIGNATURE_PAGE_BG : ESTATE_PAGE_BG,
        }}
      >
        <div
          className="absolute inset-0 opacity-10 pointer-events-none"
          aria-hidden
          style={{
            backgroundImage:
              "radial-gradient(circle at 20% 50%, rgba(255,255,255,0.14) 0%, transparent 50%), radial-gradient(circle at 80% 50%, rgba(255,255,255,0.12) 0%, transparent 50%)",
          }}
        />
        <div className="relative z-[1] max-w-3xl mx-auto px-5 py-12 md:py-16 text-center">
          <div className="flex justify-center mb-2">
            <YugoLogo size={36} variant="cream" />
          </div>
          <div className="w-12 h-px mx-auto mb-6 bg-white/30" />
          <h1 className="font-hero text-[30px] md:text-[36px] text-white leading-snug mb-3">
            {hero.headline}
          </h1>
          <p
            className="max-w-md mx-auto text-[15px] md:text-[16px] leading-relaxed font-medium"
            style={{ color: HERO_SUBTITLE }}
          >
            {hero.subtitle}
          </p>

          {/* Quote meta, vertical rules between columns (visible all breakpoints; row scrolls on very narrow screens) */}
          <div className="mt-8 flex flex-nowrap items-stretch justify-center gap-x-0 gap-y-0 overflow-x-auto pb-1 [scrollbar-width:thin]">
            <div className="text-left min-w-0 shrink-0 px-4 sm:px-6">
              <p
                className="text-[11px] font-semibold tracking-[0.14em] uppercase"
                style={{ color: HERO_META_LABEL }}
              >
                Your quote
              </p>
              <p
                className="text-[14px] font-semibold"
                style={{ color: HERO_META_VALUE }}
              >
                {SERVICE_LABEL[quote.service_type] ??
                  getDisplayLabel(quote.service_type, "service_type") ??
                  "Personalized estimate"}
              </p>
            </div>
            <div
              className="w-px shrink-0 self-stretch min-h-[3rem] bg-white/30"
              aria-hidden
            />
            <div className="text-left min-w-0 shrink-0 px-4 sm:px-6">
              <p
                className="text-[11px] font-semibold tracking-[0.14em] uppercase"
                style={{ color: HERO_META_LABEL }}
              >
                {dateLabel}
              </p>
              <p
                className="text-[14px] font-semibold"
                style={{ color: HERO_META_VALUE }}
              >
                {ldDeliveryWindow
                  ? ldDeliveryWindow
                  : quote.move_date
                    ? formatMoveDate(quote.move_date)
                    : "TBD"}
              </p>
            </div>
            {quote.expires_at && (
              <>
                <div
                  className="w-px shrink-0 self-stretch min-h-[3rem] bg-white/30"
                  aria-hidden
                />
                <div className="text-left min-w-0 shrink-0 px-4 sm:px-6">
                  <p
                    className="text-[11px] font-semibold tracking-[0.14em] uppercase"
                    style={{ color: HERO_META_LABEL }}
                  >
                    Valid
                  </p>
                  <p
                    className="text-[14px] font-semibold"
                    style={{ color: HERO_META_VALUE }}
                  >
                    {expiresValue(quote.expires_at)}
                  </p>
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      {furthestStepReached >= 2 && !booked && (
        <ProgressBar
          currentStep={currentStep}
          onStepClick={handleStepClick}
          premiumShellKind={shellKind}
        />
      )}

      {isWhiteGlove && !booked && (
        <ProgressBar
          currentStep={wgCurrentStep}
          steps={WG_STEPS}
          onStepClick={handleWgStepClick}
          premiumShellKind={shellKind}
        />
      )}

      <div className="max-w-4xl md:max-w-5xl lg:max-w-7xl mx-auto px-5 md:px-6">
        {/* ═══ GUARANTEED PRICE + seasonal + tier or service layouts (cream island, or full wine when Estate tier selected) ═══ */}
        <div
          className={
            premiumShell
              ? shellKind === "wine"
                ? "bg-[#2B0416] text-[#F9EDE4] -mx-5 md:-mx-6 px-5 md:px-6 pt-3 pb-10 mb-2 rounded-b-md"
                : "bg-[#15261A] text-[#F4FAF5] -mx-5 md:-mx-6 px-5 md:px-6 pt-3 pb-10 mb-2 rounded-b-md"
              : "bg-[#FFFBF7] text-gray-900 -mx-5 md:-mx-6 px-5 md:px-6 pt-3 pb-10 mb-2 rounded-b-md"
          }
        >
          {/* Fix #8: Building profile lifted ABOVE the price chart.
             These questions are pricing INPUTS (commercial tenants on
             lower floors, above 20th floor, old/small elevators all
             affect crew time + truck pick). Asking them AFTER the price
             is shown made clients wonder if answering "yes" would jack
             up the quote, implicit pressure to lie. Asking BEFORE the
             price chart frames them honestly as scoping questions.
             Note: the card POSTs to client-building-intelligence on
             change so the coordinator sees responses in admin; pricing
             does not recompute client-side (that's by design, engine
             re-runs require regenerate). */}
          {isResidential && tiers && !booked && (
            <div className="mb-6">
              <ClientBuildingIntelCard
                quoteId={quote.quote_id}
                publicActionToken={publicActionToken}
                shellKind={shellKind}
                fromAccess={quote.from_access}
                onDarkSurface={premiumShell}
              />
            </div>
          )}


          {/* Coordinator's note for this quote (factors_applied.quote_notes).
             Shown to the client across every service type so anything the
             structured fields do not capture still reaches them. */}
          {(() => {
            const note =
              typeof factorsApplied?.quote_notes === "string"
                ? factorsApplied.quote_notes.trim()
                : "";
            if (!note) return null;
            return (
              <div className="mb-6">
                <div
                  className={`rounded-2xl border p-5 ${
                    premiumShell
                      ? "border-white/15 bg-white/[0.04]"
                      : "border-[var(--brd)] bg-[var(--card)]"
                  }`}
                >
                  <p
                    className={`mb-1 text-[11px] font-medium uppercase tracking-wide ${
                      premiumShell ? "text-white/60" : "text-[var(--tx3)]"
                    }`}
                  >
                    A note for you
                  </p>
                  <p
                    className={`whitespace-pre-wrap text-[length:var(--text-base)] leading-relaxed ${
                      premiumShell ? "text-white/90" : "text-[var(--tx)]"
                    }`}
                  >
                    {note}
                  </p>
                </div>
              </div>
            );
          })()}

          {/* ═══ Tier cards (residential) or service-type layouts ═══ */}
          {/* Fix #8: ClientBuildingIntelCard moved out of this section
             and rendered above the seasonal pricing banner, keep this
             section focused on tier selection so the visual order is
             building scope → price context → tier choice. */}
          {isResidential && tiers ? (
            <section ref={tiersRef} className="scroll-mt-6">
              <ResidentialLayout
                quote={quoteForDisplay}
                tiers={tiers}
                selectedTier={selectedTier}
                onSelectTier={handleSelectTier}
                recommendedTier={recommendedTierNorm}
                /* Quote-time presentation mode picked by the coordinator.
                   ResidentialLayout self-defends if the mode isn't valid
                   for the current recommendedTier (forces comparison). */
                presentationMode={
                  (
                    (quote as { presentation_mode?: string }).presentation_mode
                  )?.trim() === "estate_only"
                    ? "estate_only"
                    : (quote as { presentation_mode?: string }).presentation_mode === "estate_featured"
                      ? "estate_featured"
                      : "comparison"
                }
                hasSelection={false}
                darkShellInk={darkInk}
                tierFeaturesConfig={residentialTierFeatures}
                tierCardAdditions={residentialTierCardAdditions}
                useAdditiveTierCards={residentialTierUseAdditiveCards}
                tierMetaMap={residentialTierMeta}
              />
            </section>
          ) : quote.service_type === "long_distance" ? (
            <>
              <InclusionsShowcase
                ref={comparisonRef}
                selectedTier={selectedTier}
                isResidential={isResidential}
                baseTierFallback={inclusionsBaseTier}
                residentialTierFeatures={residentialTierFeatures}
                truckPrimary={flooredTruckPrimary}
                truckSecondary={quote.truck_secondary}
                crewSize={flooredCrewSize}
                assemblyRequired={quote.assembly_override ?? quote.assembly_required}
                truckPricingNote={truckBreakdownClientNote}
              />
              <LongDistanceLayout
                quote={quote}
                onConfirm={handleConfirm}
                confirmed={confirmed}
                protectionSlot={protectionSlotForLayout}
              />
            </>
          ) : quote.service_type === "office_move" ? (
            <>
              {/* The residential inclusions showcase carries residential copy
                  (released value, room-of-choice, "crew of 2") that does not fit
                  a commercial move. Office tiered quotes carry their inclusions
                  inside the tier cards, so suppress it there. */}
              {!isOfficeTiered && (
                <InclusionsShowcase
                  ref={comparisonRef}
                  selectedTier={selectedTier}
                  isResidential={isResidential}
                  baseTierFallback={inclusionsBaseTier}
                  residentialTierFeatures={residentialTierFeatures}
                  truckPrimary={flooredTruckPrimary}
                  truckSecondary={quote.truck_secondary}
                  crewSize={flooredCrewSize}
                  assemblyRequired={quote.assembly_override ?? quote.assembly_required}
                  truckPricingNote={truckBreakdownClientNote}
                />
              )}
              <OfficeLayout
                quote={quoteForDisplay}
                tiers={isOfficeTiered ? tiers : null}
                selectedTier={selectedTier}
                onSelectTier={handleSelectTier}
                recommendedTier={
                  isOfficeTiered
                    ? ((quote as { recommended_tier?: string | null }).recommended_tier as
                        | "essential"
                        | "signature"
                        | "priority"
                        | null) ?? "priority"
                    : null
                }
                presentationMode={(() => {
                  const m = String(
                    (quote as { presentation_mode?: string | null })
                      .presentation_mode ?? "",
                  )
                    .trim()
                    .toLowerCase();
                  if (m === "priority_only") return "priority_only";
                  if (m === "priority_featured") return "priority_featured";
                  return "comparison";
                })()}
                premiumShellKind={shellKind}
                onConfirm={handleConfirm}
                confirmed={confirmed}
              />
            </>
          ) : quote.service_type === "single_item" ? (
            <>
              {/* Residential single-item moves shouldn't see the
                  commercial "Your Delivery Includes / Shipment visibility"
                  feature grid, SingleItemLayout below has its own
                  "What's Included" section. Only commercial deliveries
                  (dock-to-dock, vendor-shipped) render the logistics
                  showcase. Detection: see singleItemMode useMemo. */}
              {singleItemMode === "commercial" ? (
                <InclusionsShowcase
                  ref={comparisonRef}
                  selectedTier={selectedTier}
                  isResidential={isResidential}
                  baseTierFallback={inclusionsBaseTier}
                  residentialTierFeatures={residentialTierFeatures}
                  truckPrimary={flooredTruckPrimary}
                  truckSecondary={quote.truck_secondary}
                  crewSize={flooredCrewSize}
                  variant="logistics"
                  truckPricingNote={truckBreakdownClientNote}
                />
              ) : null}
              <SingleItemLayout
                quote={quoteForDisplay}
                onConfirm={handleConfirm}
                confirmed={confirmed}
                protectionSlot={protectionSlotForLayout}
              />
            </>
          ) : quote.service_type === "white_glove" ? (
            <>
              <InclusionsShowcase
                ref={comparisonRef}
                selectedTier={selectedTier}
                isResidential={isResidential}
                baseTierFallback={inclusionsBaseTier}
                residentialTierFeatures={residentialTierFeatures}
                truckPrimary={flooredTruckPrimary}
                truckSecondary={quote.truck_secondary}
                crewSize={flooredCrewSize}
                variant="logistics"
                logisticsClientPreset="white_glove"
                whiteGloveKind={wgKind}
                premiumShellKind={shellKind}
                truckPricingNote={truckBreakdownClientNote}
              />
              <WhiteGloveLayout
                quote={quoteForDisplay}
                onConfirm={handleConfirm}
                confirmed={confirmed}
                premiumShellKind={shellKind}
                whiteGloveKind={wgKind}
                protectionSlot={protectionSlotForLayout}
              />
              {/*
                Suppress the whole "Your inventory" wrapper on WG when the
                quote has neither inventory items nor client-declared box
                count — an empty "No room-by-room inventory listed" panel
                on a premium White Glove quote reads like broken chrome,
                not like premium restraint. The rest of the WG page carries
                the scope story via ScopeCard / Includes, so nothing is lost.
              */}
              {(() => {
                const items = (quote.inventory_items ?? []) as { quantity?: number }[];
                const itemCount = items.reduce((s, i) => s + (i.quantity ?? 1), 0);
                const boxCount = quote.client_box_count ?? 0;
                if (itemCount === 0 && boxCount === 0) return null;
                return (
                  <div
                    className={`mt-10 pt-8 border-t max-w-3xl mx-auto w-full ${shellBorderTopClass}`}
                  >
                    <p
                      className={`${QUOTE_EYEBROW_CLASS} mb-3`}
                      style={{ color: shellInk.muted }}
                    >
                      Your inventory
                    </p>
                    <InventoryCollapsible
                      quote={quoteForDisplay}
                      selectedAddons={selectedAddons}
                      selectedTier={selectedTier}
                      omitOuterChrome
                      premiumShellKind={shellKind}
                    />
                  </div>
                );
              })()}
            </>
          ) : quote.service_type === "specialty" ? (
            /* SpecialtyLayout owns its own "Service Includes" grid (specialty
               crew, handling equipment, custom crating, $5M cargo). The
               residential InclusionsShowcase rendered the Essential template
               here (16ft truck, "crew of 2", wrap 3 pieces, $0.60/lb) which is
               wrong for a specialty haul, so it is intentionally not rendered,
               mirroring the residential single-item path. */
            <SpecialtyLayout
              quote={quoteForDisplay}
              onConfirm={handleConfirm}
              confirmed={confirmed}
              protectionSlot={protectionSlotForLayout}
            />
          ) : quote.service_type === "b2b_oneoff" ||
            quote.service_type === "b2b_delivery" ? (
            <B2BOneOffLayout
              quote={quoteForDisplay}
              onConfirm={handleConfirm}
              onPayInFull={handleB2bPayInFull}
              confirmed={confirmed}
              branding={branding}
              protectionSlot={protectionSlotForLayout}
              coverageCost={valuationCost}
            />
          ) : quote.service_type === "event" ? (
            <>
              <InclusionsShowcase
                ref={comparisonRef}
                selectedTier={selectedTier}
                isResidential={isResidential}
                baseTierFallback={inclusionsBaseTier}
                residentialTierFeatures={residentialTierFeatures}
                truckPrimary={flooredTruckPrimary}
                truckSecondary={quote.truck_secondary}
                crewSize={flooredCrewSize}
                variant="event"
                premiumShellKind={shellKind}
                eventFeatures={eventFeatures}
                showEventSetupFeature={
                  Number(
                    (quote.factors_applied as Record<string, unknown> | null)
                      ?.setup_fee,
                  ) > 0
                }
                showEventTeardownFeature={
                  (quote.factors_applied as Record<string, unknown> | null)
                    ?.event_has_return_leg !== false
                }
                truckPricingNote={truckBreakdownClientNote}
              />
              <EventLayout
                quote={quoteForDisplay}
                onConfirm={handleConfirm}
                confirmed={confirmed}
                /* $5M cargo coverage is included; this slot is the OPTIONAL
                   additional-coverage riders + high-value declarations (the WG
                   rider ladder, not the residential tier valuation ladder). */
                protectionSlot={protectionSlotForLayout}
                coverageCost={valuationCost}
                premiumShellKind={shellKind}
              />
            </>
          ) : quote.service_type === "labour_only" ? (
            <LabourOnlyLayout
              quote={quoteForDisplay}
              onConfirm={handleConfirm}
              confirmed={confirmed}
              protectionSlot={protectionSlotForLayout}
            />
          ) : quote.service_type === "bin_rental" ? (
            <BinRentalLayout
              quote={quoteForDisplay}
              onConfirm={handleConfirm}
              confirmed={confirmed}
            />
          ) : quote.custom_price != null ? (
            <>
              <InclusionsShowcase
                ref={comparisonRef}
                selectedTier={selectedTier}
                isResidential={isResidential}
                baseTierFallback={inclusionsBaseTier}
                residentialTierFeatures={residentialTierFeatures}
                truckPrimary={flooredTruckPrimary}
                truckSecondary={quote.truck_secondary}
                crewSize={flooredCrewSize}
                assemblyRequired={quote.assembly_override ?? quote.assembly_required}
                truckPricingNote={truckBreakdownClientNote}
              />
              <FallbackPrice
                price={quote.custom_price}
                onConfirm={handleConfirm}
                confirmed={confirmed}
              />
            </>
          ) : null}
        </div>

        {showDeclineHint && !(isResidential && tiers) && (
          <div
            className="text-center py-8 mt-10 px-2"
            style={{ borderTop: `1px solid ${declineFooterBorder}` }}
          >
            <p
              className="text-[13px] leading-relaxed"
              style={{ color: shellInk.muted }}
            >
              Not the right time?{" "}
              <button
                type="button"
                onClick={() => {
                  setDeclineFormError(null);
                  setShowDeclineModal(true);
                }}
                className="underline underline-offset-2 transition-opacity hover:opacity-75 font-medium"
                style={{ color: shellInk.body }}
              >
                Let us know
              </button>
            </p>
          </div>
        )}

        {isResidential && tiers ? (
          <>
            {isEstateFlow ? (
              <EstateExperienceSection
                ref={comparisonRef}
                truckLabel={
                  quote.truck_primary
                    ? flooredTruckLabel(
                        quote.truck_primary,
                        quote.move_size,
                        quote.truck_secondary,
                      )
                    : "Your dedicated moving truck"
                }
                crewSize={flooredCrewSize}
              />
            ) : (
              <section className="scroll-mt-6">
                <InclusionsShowcase
                  ref={comparisonRef}
                  selectedTier={selectedTier}
                  isResidential={isResidential}
                  baseTierFallback={inclusionsBaseTier}
                  residentialTierFeatures={residentialTierFeatures}
                  truckPrimary={flooredTruckPrimary}
                  truckSecondary={quote.truck_secondary}
                  crewSize={flooredCrewSize}
                  assemblyRequired={quote.assembly_override ?? quote.assembly_required}
                  truckPricingNote={truckBreakdownClientNote}
                  premiumShellKind={shellKind}
                />
              </section>
            )}
          </>
        ) : null}

        {showDeclineHint && isResidential && tiers && (
          <div
            className="text-center py-8 px-2"
            style={{ borderTop: `1px solid ${declineFooterBorder}` }}
          >
            <p
              className="text-[13px] leading-relaxed"
              style={{ color: shellInk.muted }}
            >
              Not the right time?{" "}
              <button
                type="button"
                onClick={() => {
                  setDeclineFormError(null);
                  setShowDeclineModal(true);
                }}
                className="underline underline-offset-2 transition-opacity hover:opacity-75 font-medium"
                style={{ color: shellInk.body }}
              >
                Let us know
              </button>
            </p>
          </div>
        )}

        {moveProjectData &&
          ((isResidential && tiers) ||
            quote.service_type === "office_move" ||
            quote.service_type === "long_distance" ||
            quote.service_type === "white_glove") && (
            <section className="scroll-mt-6 mb-10 w-full">
              <MoveProjectQuoteTimeline
                data={moveProjectData}
                shellKind={shellKind}
                forceOffice={quote.service_type === "office_move"}
                projectQuoteBreakdown={moveProjectQuoteBreakdown}
              />
            </section>
          )}

        {/* ═══ SECTION 2: ADD-ONS ═══ */}
        {/* White Glove has no client "Customize" step, scope and protection are
            coordinator-configured / handled by the protection rider ladder, so
            the add-on section is suppressed (avoids duplicating insurance). */}
        {!isWhiteGlove &&
          (residentialSectionAtLeast(2) || (!isResidential && isConfirmed)) &&
          quote.service_type !== "bin_rental" &&
          (applicableAddons.length > 0 ||
            (isResidential && selectedTier === "estate")) &&
          !booked && (
            <section ref={addonsRef} className="scroll-mt-6">
              {isResidential && currentStep >= 2 && (
                <button
                  type="button"
                  onClick={handleBack}
                  className="text-[12px] font-medium mb-4 transition-opacity hover:opacity-70 flex items-center gap-1"
                  style={{ color: shellInk.body }}
                >
                  ← Back
                </button>
              )}
              <AddOnsSection
                addons={applicableAddons}
                allAddons={allAddons}
                includedAddons={adminIncludedAddons}
                selectedAddons={selectedAddons}
                updateVariantRow={updateVariantRow}
                addVariantRow={addVariantRow}
                removeVariantRow={removeVariantRow}
                basePrice={basePrice}
                addonTotal={addonTotal}
                valuationCost={valuationCost}
                tax={tax}
                grandTotal={grandTotal}
                deposit={deposit}
                selectedTierData={
                  isResidential && selectedTier && tiers?.[selectedTier]
                    ? tiers[selectedTier]
                    : null
                }
                /* Fix #7: Estate clients should see every add-on immediately
                  , no "View all" hidden state. The selectedTierKey lets
                   AddOnsSection initialise showAll = true when Estate. */
                selectedTierKey={isResidential ? selectedTier : null}
                moveSize={quote.move_size}
                toggleAddon={toggleAddon}
                updateQty={updateQty}
                updateTierIdx={updateTierIdx}
                isProgressive={isResidential}
                onContinue={handleAddonsComplete}
                showContinueButton={
                  isResidential && currentStep <= 2 && furthestStepReached >= 2
                }
                premiumShellKind={shellKind}
                estateVoiceChrome={isEstateFlow}
              />
            </section>
          )}

        {/* ═══ SECTION 3: VALUATION PROTECTION ═══ */}
        {/*
          Non-residential surfaces used to hide Protection until the client
          clicked Confirm — by then the buying moment had passed and the
          Enhanced upgrade might as well have been invisible. Residential
          shows it in-flow (step 3), non-residential now sees it on first
          load alongside the price so it's part of the sales pitch.
          bin_rental (no goods handled) and labour_only (client owns the
          goods, Yugo only supplies muscle) never render it — a coverage
          section on a "we don't touch your stuff" job reads misleading.
        */}
        {/*
          When layoutOwnsProtection is true (LD / WG / Event / Single Item /
          Specialty), the ValuationProtectionCard renders inside the layout
          just above the Investment Summary via protectionSlot. Skip the
          outer section so the card doesn't render twice.
        */}
        {!layoutOwnsProtection &&
          (residentialSectionAtLeast(3) || !isResidential) &&
          quote.service_type !== "bin_rental" &&
          !booked && (
            <section ref={protectionRef} className="scroll-mt-6">
              {isResidential && currentStep >= 3 && (
                <button
                  type="button"
                  onClick={handleBack}
                  className="text-[12px] font-medium mb-4 transition-opacity hover:opacity-70 flex items-center gap-1"
                  style={{ color: shellInk.body }}
                >
                  ← Back
                </button>
              )}
              {protectionCardNode}
              {isResidential &&
                currentStep <= 3 &&
                furthestStepReached >= 3 && (
                  <div className="mt-6 pb-10 flex flex-col items-center gap-3">
                    <button
                      type="button"
                      onClick={handleProtectionComplete}
                      className={
                        premiumShell
                          ? compactPremiumCtaClass
                          : residentialSolidCtaClass
                      }
                      style={
                        premiumShell ? undefined : { backgroundColor: FOREST }
                      }
                    >
                      Continue
                    </button>
                  </div>
                )}
            </section>
          )}

        {/* ═══ SECTION 4: CONFIRM DETAILS ═══ */}
        {(residentialSectionAtLeast(4) || (!isResidential && isConfirmed)) &&
          !booked && (
            <section ref={confirmRef} className="scroll-mt-6">
              {isResidential && currentStep >= 4 && (
                <button
                  type="button"
                  onClick={handleBack}
                  className="text-[12px] font-medium mb-4 transition-opacity hover:opacity-70 flex items-center gap-1"
                  style={{ color: shellInk.body }}
                >
                  ← Back
                </button>
              )}
              {isResidential && selectedTier && tiers?.[selectedTier] && (
                <ConfirmDetailsSection
                  quote={quoteForDisplay}
                  selectedTier={selectedTier}
                  packageLabel={packageLabel}
                  contractAddonsList={contractAddonsList}
                  addonTotal={addonTotal}
                  valuationUpgradeSelected={valuationUpgradeSelected}
                  includedValuation={includedValuation}
                  selectedAddons={selectedAddons}
                  pickupRows={clientPickupRows}
                  dropoffRows={clientDropoffRows}
                  premiumShellKind={shellKind}
                  tax={tax}
                  grandTotal={grandTotal}
                  deposit={deposit}
                  totalBeforeTax={totalBeforeTax}
                  referralDiscountAmt={referralDiscountAmt}
                  basePrice={basePrice}
                  valuationCost={valuationCost}
                  hideEstateScheduleSummary={Boolean(moveProjectData)}
                />
              )}
              {/* Referral code, for residential, inside confirm; for non-residential, standalone */}
              {(!isResidential || furthestStepReached >= 4) && (
                <div
                  className={`mb-6 px-4 py-3.5 rounded-lg border ${shellBorderTopClass}`}
                  style={{
                    backgroundColor: premiumShell
                      ? shellKind === "wine"
                        ? "rgba(102,20,61,0.12)"
                        : "rgba(74,107,82,0.16)"
                      : `${FOREST}08`,
                  }}
                >
                  <p
                    className={`${QUOTE_EYEBROW_CLASS} mb-3`}
                    style={{ color: shellInk.muted }}
                  >
                    Have a referral code?
                  </p>
                  <div className="flex gap-2 flex-wrap sm:flex-nowrap">
                    <input
                      value={referralCode}
                      onChange={(e) => {
                        setReferralCode(e.target.value.toUpperCase());
                        setReferralMsg("");
                      }}
                      placeholder="YUGO-NAME-XXXX"
                      disabled={referralVerified}
                      className="flex-1 min-w-[12rem] px-3 py-2.5 rounded-none border text-[12px] font-mono focus:outline-none text-[#2C3E2D] placeholder:text-[#5D6B5E]"
                      style={{
                        borderColor: referralVerified
                          ? "#2D9F5A"
                          : `${FOREST}20`,
                        background: referralVerified ? "#F0FFF4" : "white",
                      }}
                    />
                    {!referralVerified && (
                      <button
                        type="button"
                        onClick={verifyReferral}
                        disabled={!referralCode.trim()}
                        className="px-5 py-2.5 rounded-none border-0 text-[10px] font-bold uppercase tracking-[0.12em] disabled:opacity-50 transition-opacity"
                        style={{ background: FOREST, color: "white" }}
                      >
                        Apply
                      </button>
                    )}
                  </div>
                  {referralMsg && (
                    <p
                      className={`mt-1.5 text-[11px] font-medium ${referralVerified ? "text-[#2D9F5A]" : "text-red-500"}`}
                    >
                      <SafeText fallback="We couldn't process that code. Try again or contact us.">
                        {referralMsg}
                      </SafeText>
                    </p>
                  )}
                </div>
              )}
              {isResidential &&
                currentStep <= 4 &&
                furthestStepReached >= 4 && (
                  <div className="mb-6 flex flex-col items-center gap-3">
                    <button
                      type="button"
                      onClick={handleConfirmComplete}
                      className={
                        premiumShell
                          ? compactPremiumCtaClass
                          : residentialSolidCtaClass
                      }
                      style={
                        premiumShell ? undefined : { backgroundColor: FOREST }
                      }
                    >
                      {isResidential
                        ? "Review & reserve"
                        : "Proceed to payment"}
                    </button>
                  </div>
                )}
            </section>
          )}

        {/* ═══ SOCIAL PROOF + TRUST BAR ═══ */}
        <section className={`mb-10 pt-6 border-t ${shellBorderTopClass}`}>
          <div>
            <div
              className={`grid grid-cols-2 sm:gap-4 text-center max-w-md mx-auto sm:max-w-none ${
                showCargoInsuranceTrust ? "sm:grid-cols-3" : "sm:grid-cols-2"
              }`}
            >
              <div className={trustBarTopLeftClass}>
                <p
                  className="text-sm sm:text-[13px] font-bold tracking-tight"
                  style={{ color: shellInk.primary }}
                >
                  {googleReviewCountLabel}
                </p>
                <p
                  className="text-[11px] sm:text-[12px] leading-snug mt-1 mx-auto sm:max-w-none px-0.5"
                  style={{ color: shellInk.body }}
                >
                  5-star rated on Google
                </p>
              </div>
              {showCargoInsuranceTrust ? (
                <div className={trustBarTopRightClass}>
                  <p
                    className="text-sm sm:text-[13px] font-bold tracking-tight"
                    style={{ color: shellInk.primary }}
                  >
                    $5M Insurance
                  </p>
                  <p
                    className="text-[11px] sm:text-[12px] leading-snug mt-1 mx-auto sm:max-w-none px-0.5"
                    style={{ color: shellInk.body }}
                  >
                    Full cargo coverage
                  </p>
                </div>
              ) : null}
              <div
                className={
                  showCargoInsuranceTrust
                    ? "col-span-2 min-w-0 pt-4 sm:col-span-1 sm:pt-0 px-2 sm:px-0"
                    : `${trustBarTopRightClass} px-2 sm:px-0`
                }
              >
                <p
                  className="text-sm sm:text-[13px] font-bold tracking-tight"
                  style={{ color: shellInk.primary }}
                >
                  Flat-Rate Guarantee
                </p>
                <p
                  className="text-[11px] sm:text-[12px] leading-snug mt-1 max-w-[18rem] mx-auto sm:max-w-none"
                  style={{ color: shellInk.body }}
                >
                  No hidden fees on quoted scope.
                </p>
              </div>
            </div>
            <div className="mt-6 flex items-center justify-center gap-3 sm:gap-4 max-w-lg mx-auto px-2">
              <div
                className="flex-1 min-w-[1.5rem] h-px max-w-[4.5rem] sm:max-w-none"
                style={{
                  backgroundColor: premiumShell
                    ? "rgba(249, 237, 228, 0.28)"
                    : "rgba(44, 62, 45, 0.18)",
                }}
              />
              <p
                className="text-center text-balance text-[12px] sm:text-[13px] font-semibold leading-snug tracking-tight shrink-0 max-w-[20rem] sm:max-w-[22rem]"
                style={{ color: shellInk.primary }}
              >
                {isB2BDeliveryQuoteServiceType(quote.service_type)
                  ? "Trusted by leading Toronto businesses"
                  : "Trusted by leading Toronto businesses and homeowners"}
              </p>
              <div
                className="flex-1 min-w-[1.5rem] h-px max-w-[4.5rem] sm:max-w-none"
                style={{
                  backgroundColor: premiumShell
                    ? "rgba(249, 237, 228, 0.28)"
                    : "rgba(44, 62, 45, 0.18)",
                }}
              />
            </div>
          </div>
        </section>

        {/* ═══ DATE AVAILABILITY ═══ */}
        {slotsRemaining != null &&
          slotsRemaining <= 2 &&
          slotsRemaining > 0 &&
          quote.move_date &&
          !booked && (
            <section className={`mb-6 pt-6 border-t ${shellBorderTopClass}`}>
              <div
                className="px-5 py-3.5"
                style={{ backgroundColor: "#FFF8E1" }}
              >
                <p
                  className="text-[12px] font-medium leading-snug"
                  style={{ color: "#8B6914" }}
                >
                  High demand - only {slotsRemaining} slot
                  {slotsRemaining > 1 ? "s" : ""} remaining for{" "}
                  {new Date(quote.move_date + "T00:00:00").toLocaleDateString(
                    "en-CA",
                    {
                      month: "long",
                      day: "numeric",
                    },
                  )}
                </p>
              </div>
            </section>
          )}

        {/* ═══ SECTION 5: AGREEMENT + PAYMENT ═══ */}
        {(residentialSectionAtLeast(5) || (!isResidential && isConfirmed)) &&
          !booked && (
            <section
              ref={paymentRef}
              className={`mb-10 pt-6 scroll-mt-6 border-t ${shellBorderTopClass}`}
            >
              {isResidential && currentStep === 5 && (
                <button
                  type="button"
                  onClick={handleBack}
                  className="text-[12px] font-medium mb-4 transition-opacity hover:opacity-70 flex items-center gap-1"
                  style={{ color: shellInk.body }}
                >
                  ← Back
                </button>
              )}
              <h2
                className="text-2xl md:text-3xl font-serif mb-2 text-center"
                style={{ color: shellInk.primary }}
              >
                Reserve Your Date
              </h2>
              <p
                className="text-[12px] leading-relaxed mb-6 max-w-xl mx-auto text-center"
                style={{ color: shellInk.body }}
              >
                Review and sign below to reserve your date. Payment or invoice
                confirmation is the next step when your quote requires it.
              </p>
              <div ref={contractRef} className="max-w-3xl mx-auto w-full">
                <ContractSign
                  quoteData={contractData}
                  companyLegalName={branding.companyLegal}
                  companyDisplayName={branding.brand}
                  agreementPremiumShell={
                    // Office Priority shares the wine shell with Estate.
                    // Until 2026-06-29 this prop was gated on isEstateFlow
                    // (residential only), so office Priority Reserve-
                    // Your-Date rendered with FOREST/WINE colors on a
                    // WINE page background -- everything wine-on-wine,
                    // invisible. Oche flagged: "the wine and green text
                    // can not be seen. make them the cream/offwhite
                    // colour".
                    isEstateFlow ||
                    (isOfficeTiered && selectedTier === "priority")
                      ? "wine"
                      : isSignatureFlow || isWhiteGlove || isEvent ||
                          (isOfficeTiered && selectedTier === "signature")
                        ? "signature"
                        : undefined
                  }
                  onSigned={(data) => {
                    setSignedName(data.typed_name);
                    setContractSigned(true);
                    trackEvent("payment_started", {
                      tier: selectedTier,
                      total: grandTotal,
                      deposit,
                      addon_count: selectedAddons.size,
                    });
                    trackEngagement("payment_started", {
                      tier: selectedTier,
                      total: grandTotal,
                      deposit,
                    });
                  }}
                  onContractStarted={() => trackEvent("contract_started")}
                />
              </div>
            </section>
          )}

        {/* ═══ PAYMENT (inside Section 5, after contract signed) ═══ */}
        {(residentialSectionAtLeast(5) || (!isResidential && isConfirmed)) &&
          contractSigned &&
          !booked && (
            <section className={`mb-10 pt-6 border-t ${shellBorderTopClass}`}>
              {String(quote.status || "").toLowerCase() === "payment_failed" &&
                openPaymentRetry &&
                !quoteBookingLocked && (
                  <div
                    className="mb-5 px-4 py-3 text-[12px] font-medium rounded-md border"
                    style={{
                      backgroundColor: "rgba(45, 159, 90, 0.08)",
                      borderColor: "rgba(44, 62, 45, 0.25)",
                      color: "#2C3E2D",
                    }}
                    role="status"
                  >
                    Your agreement is signed. Complete payment below to confirm
                    your booking.
                  </div>
                )}
              {quoteBookingLocked && (
                <div
                  className="mb-5 px-4 py-3 text-[12px] font-medium"
                  style={{ backgroundColor: "#FFF4E5", color: "#8B4513" }}
                  role="status"
                >
                  This quote has expired. Refresh the page or contact us for a
                  new quote. Payment is disabled.
                </div>
              )}
              <div className="mb-6">
                <h2
                  className="text-2xl font-serif mb-2 text-center"
                  style={{ color: shellInk.primary }}
                >
                  {b2bInvoiceBooking ? `Invoice (${b2bInvoiceTermsLabel})` : "Payment"}
                </h2>
                <p
                  className="text-[12px] leading-relaxed max-w-xl mx-auto text-center"
                  style={{ color: shellInk.body }}
                >
                  {b2bInvoiceBooking
                    ? b2bInvoiceTermsDays
                      ? `No card required. We will email an invoice; payment is due within ${b2bInvoiceTermsDays} days of the invoice date.`
                      : "No card required. We will email an invoice; payment is due on completion of the job."
                    : binRentalBooking
                      ? "Full payment confirms your rental. Your card stays on file for any late or missing-item fees."
                      : isB2BDeliveryQuoteServiceType(quote.service_type)
                        ? "Full payment (including HST) is required to confirm this commercial delivery booking."
                        : "Complete your booking with a secure deposit payment."}
                </p>
              </div>
              <div>
                {b2bInvoiceBooking ? (
                  <div className="space-y-4">
                    <div
                      className="text-[12px] leading-relaxed space-y-2 pb-2"
                      style={{ color: shellInk.body }}
                    >
                      <p
                        className="font-semibold text-[11px] uppercase tracking-[0.1em]"
                        style={{ color: shellInk.muted }}
                      >
                        Payment terms
                      </p>
                      <ul className="list-disc pl-4 space-y-1">
                        <li>
                          {b2bInvoiceTermsDays
                            ? `${b2bInvoiceTermsLabel}, balance due within ${b2bInvoiceTermsDays} days of invoice date.`
                            : "Balance due on completion of the job."}
                        </li>
                        <li>
                          Your delivery is confirmed; our coordinator may reach
                          out with invoice details.
                        </li>
                        <li>
                          Taxes and quoted add-ons are included in your quote
                          total unless noted otherwise.
                        </li>
                      </ul>
                    </div>
                    {invoiceConfirmError ? (
                      <p
                        className="text-[12px] font-medium"
                        style={{ color: WINE }}
                      >
                        <SafeText fallback="We couldn't confirm your booking. Please try again or contact us.">
                          {invoiceConfirmError}
                        </SafeText>
                      </p>
                    ) : null}
                    <button
                      type="button"
                      disabled={
                        quoteBookingLocked ||
                        invoiceConfirmLoading ||
                        !signedName.trim() ||
                        !(contactEmail ?? "").trim()
                      }
                      onClick={() => void handleB2bInvoiceConfirm()}
                      className="w-full py-3.5 rounded-none text-[11px] font-bold uppercase tracking-[0.12em] text-white transition-opacity disabled:opacity-50"
                      style={{
                        backgroundColor: premiumCtaFill,
                      }}
                    >
                      {invoiceConfirmLoading
                        ? "Confirming…"
                        : "Confirm booking (invoice)"}
                    </button>
                  </div>
                ) : (
                  <>
                    {bookingRequiresFullPayment && (
                      <div
                        className="mb-3 rounded-xl border px-4 py-3"
                        style={{
                          borderColor: `${WINE}33`,
                          backgroundColor: `${WINE}0D`,
                        }}
                      >
                        <p
                          className="text-[10px] font-bold uppercase tracking-[0.12em] mb-1"
                          style={{ color: WINE }}
                        >
                          Full payment due now
                        </p>
                        <p
                          className="text-[12px] leading-snug"
                          style={{ color: shellInk.body }}
                        >
                          The full balance is collected at booking
                          (deposit + remaining balance together). Same total
                          as quoted, just paid in one step.
                        </p>
                      </div>
                    )}
                    <SquarePaymentForm
                      amount={bookingAmount}
                    quoteId={quote.quote_id}
                    clientName={signedName}
                    clientEmail={contactEmail ?? ""}
                    selectedTier={selectedTier}
                    selectedAddons={Array.from(selectedAddons.values())}
                    disabled={quoteBookingLocked}
                    amountHeadingColor={shellInk.muted}
                    amountValueColor={premiumShell ? shellInk.primary : WINE}
                    amountSectionRuleColor={
                      premiumShell ? premiumShellRuleRgba(shellKind) : undefined
                    }
                    footerNoteColor={shellInk.muted}
                    amountHeading={
                      // Inside the 48h window, full payment is collected
                      // up-front, see booking-payment-window.ts. Heading
                      // and submit label must reflect that or the client
                      // sees "Deposit amount" then gets charged the total.
                      bookingRequiresFullPayment
                        ? "TOTAL DUE NOW"
                        : isB2BDeliveryQuoteServiceType(quote.service_type) &&
                            !binRentalBooking
                          ? "TOTAL DUE NOW"
                          : binRentalBooking
                            ? "TOTAL DUE NOW"
                            : "DEPOSIT AMOUNT"
                    }
                    submitLabel={
                      bookingRequiresFullPayment
                        ? `PAY ${fmtPrice(bookingAmount)} & BOOK MY MOVE`
                        : binRentalBooking
                          ? `PAY ${fmtPrice(bookingAmount)} & BOOK`
                          : isB2BDeliveryQuoteServiceType(quote.service_type)
                            ? `PAY ${fmtPrice(bookingAmount)} & CONFIRM DELIVERY`
                            : `PAY ${fmtPrice(bookingAmount)} & BOOK MY MOVE`
                    }
                    onSuccess={(result) => {
                      if (
                        isB2BDeliveryQuoteServiceType(quote.service_type) &&
                        result.tracking_url
                      ) {
                        const tu = result.tracking_url.trim();
                        setDeliveryTrackingUrl(
                          tu.startsWith("http")
                            ? tu
                            : `${typeof window !== "undefined" ? window.location.origin : ""}${tu.startsWith("/") ? tu : `/${tu}`}`,
                        );
                      }
                      if (result.move_id) setPaymentMoveId(result.move_id);
                      setBooked(true);
                      // Redirect to the dedicated booking-confirmation page so
                      // the client doesn't see the tier picker beside a
                      // "You're All Set!" banner. The inline `{booked && …}`
                      // block stays in place as a defensive fallback if the
                      // redirect is interrupted (rare). B2B delivery flows
                      // that need the inline tracking URL keep working —
                      // they're rendered on the /confirmed page or via the
                      // emailed tracking link.
                      const tierParam = (selectedTier ?? "").toString();
                      const url = tierParam
                        ? `/quote/${encodeURIComponent(quote.quote_id)}/confirmed?tier=${encodeURIComponent(tierParam)}`
                        : `/quote/${encodeURIComponent(quote.quote_id)}/confirmed`;
                      router.replace(url);
                    }}
                    onError={(err) => {
                      console.error("Payment error:", err);
                    }}
                    />
                  </>
                )}
              </div>
            </section>
          )}

        {/* ═══ SUCCESS STATE ═══ */}
        {booked && (
          <section
            className={`mb-10 pt-8 text-center border-t ${shellBorderTopClass}`}
          >
            <Check
              className="w-7 h-7 mx-auto mb-4 block"
              style={{ color: shellInk.kicker }}
              aria-hidden
            />
            <h2
              className="font-serif text-2xl md:text-[1.75rem] mb-2"
              style={{ color: shellInk.primary }}
            >
              You&apos;re All Set!
            </h2>
            <p
              className="text-[length:var(--text-base)] max-w-sm mx-auto leading-relaxed"
              style={{ color: shellInk.body }}
            >
              {b2bInvoiceBooking ? (
                <>
                  Your B2B delivery is confirmed on invoice terms ({b2bInvoiceTermsLabel}).
                  We&apos;ll follow up with invoice and scheduling details by
                  email.
                </>
              ) : quote.service_type === "bin_rental" ? (
                <>
                  Your bin rental is booked. We&apos;ll send a confirmation with
                  delivery and pickup details. Our team will reach out before
                  each visit.
                </>
              ) : (
                <>
                  Your{" "}
                  {quote.service_type === "office_move"
                    ? "relocation"
                    : quote.service_type === "b2b_oneoff" ||
                        quote.service_type === "b2b_delivery" ||
                        quote.service_type === "single_item" ||
                        quote.service_type === "white_glove"
                      ? "delivery"
                      : "move"}{" "}
                  is booked. We&apos;ll send a confirmation email with all the
                  details. Our team will reach out closer to your{" "}
                  {quote.service_type === "office_move"
                    ? "relocation"
                    : quote.service_type === "b2b_oneoff" ||
                        quote.service_type === "b2b_delivery" ||
                        quote.service_type === "single_item" ||
                        quote.service_type === "white_glove"
                      ? "delivery"
                      : "move"}{" "}
                  date.
                </>
              )}
            </p>
            <div
              className={`mt-6 inline-flex items-center gap-3 px-5 py-2.5 rounded-full border ${
                shellKind === "wine"
                  ? "border-[#66143D]/35"
                  : shellKind === "signature"
                    ? "border-[#4A6B52]/40"
                    : "border-[#2C3E2D]/20"
              }`}
              style={{
                backgroundColor:
                  shellKind === "wine"
                    ? "rgba(102,20,61,0.2)"
                    : shellKind === "signature"
                      ? "rgba(74,107,82,0.22)"
                      : `${FOREST}0D`,
              }}
            >
              <span
                className="text-[11px] font-semibold"
                style={{ color: shellInk.primary }}
              >
                Quote {quote.quote_id}
              </span>
              <span className="text-[11px]" style={{ color: shellInk.muted }}>
                &middot;
              </span>
              <span className="text-[11px]" style={{ color: shellInk.primary }}>
                {fmtDate(quote.move_date)}
              </span>
            </div>
            {(paymentMoveId || deliveryTrackingUrl || b2bInvoiceBooking) && (
              <p className="text-[12px] mt-4" style={{ color: shellInk.body }}>
                A confirmation email is on its way.
                {(paymentMoveId || deliveryTrackingUrl) && !b2bInvoiceBooking
                  ? ` You can track your ${
                      quote.service_type === "office_move"
                        ? "relocation"
                        : quote.service_type === "b2b_oneoff" ||
                            quote.service_type === "b2b_delivery" ||
                            quote.service_type === "single_item" ||
                            quote.service_type === "white_glove"
                          ? "delivery"
                          : "move"
                    } status anytime.`
                  : b2bInvoiceBooking && deliveryTrackingUrl
                    ? " Use the link below to follow your delivery status."
                    : null}
              </p>
            )}
            {deliveryTrackingUrl && (
              <div className="mt-5">
                <a
                  href={deliveryTrackingUrl}
                  className="inline-flex items-center justify-center gap-2 px-8 py-3.5 rounded-none text-[11px] font-bold uppercase tracking-[0.12em] text-white transition-opacity hover:opacity-90 min-h-[48px]"
                  style={{
                    backgroundColor: premiumCtaFill,
                  }}
                >
                  Open live delivery tracking
                </a>
              </div>
            )}
            {paymentMoveId && !deliveryTrackingUrl && (
              <SchedulingAlternativesCard
                moveId={paymentMoveId}
                token={publicActionToken}
                accentColor={FOREST}
                forestColor={FOREST}
              />
            )}
          </section>
        )}

        <footer className={`py-5 text-center border-t ${shellBorderTopClass}`}>
          {/* Fix #6: This IS Yugo's own product, "Powered by Yugo" is template
             leftover that only makes sense on white-label tools. Drop the logo
             block; the Yugo wordmark already lives in the header. */}
          <YugoMarketingFooter
            contactEmail={branding.email}
            showLogo={false}
            logoVariant={premiumShell ? "cream" : "black"}
            onLightBackground={!premiumShell}
            logoSize={14}
            mutedColor={shellInk.muted}
            linkColor={shellInk.secondary}
          />
        </footer>
      </div>

      {showDeclineModal && (
        <div
          className="fixed inset-0 z-[200] flex items-center justify-center p-4 modal-overlay"
          role="presentation"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="decline-quote-title"
            className="bg-[#FFFBF7] rounded-none max-w-md w-full p-6 sm:p-7 border max-h-[min(90vh,640px)] overflow-y-auto"
            style={{ borderColor: "rgba(44,62,45,0.16)" }}
          >
            <h3
              id="decline-quote-title"
              className="font-hero text-lg sm:text-xl mb-1"
              style={{ color: WINE }}
            >
              No problem at all.
            </h3>
            <p
              className="text-[13px] leading-relaxed mb-5"
              style={{ color: FOREST_BODY }}
            >
              If you&apos;d like, tell us why so we can improve. This stops any
              follow-up emails.
            </p>

            <div className="space-y-3 mb-5">
              {(
                [
                  { value: "found_another", label: "Found another company" },
                  {
                    value: "postponed",
                    label: "Move is postponed or cancelled",
                  },
                  { value: "budget", label: "Over my budget" },
                  { value: "diy", label: "Decided to move myself" },
                  { value: "other", label: "Other reason" },
                ] as const
              ).map((option) => (
                <label
                  key={option.value}
                  className="flex items-center gap-3 cursor-pointer text-left"
                >
                  <input
                    type="radio"
                    name="decline_reason"
                    value={option.value}
                    checked={declineReason === option.value}
                    onChange={() => setDeclineReason(option.value)}
                    className="shrink-0 accent-[#2C3E2D]"
                  />
                  <span className="text-[13px]" style={{ color: FOREST_BODY }}>
                    {option.label}
                  </span>
                </label>
              ))}
            </div>

            {declineReason === "budget" && (
              <div
                className="mb-4 p-3 rounded-none text-[12px] leading-relaxed border"
                style={{
                  backgroundColor: "rgba(212,138,41,0.08)",
                  borderColor: "rgba(212,138,41,0.25)",
                  color: FOREST_BODY,
                }}
              >
                We understand budget matters. If you&apos;d like, we can revisit
                the quote or suggest our Essential package, which starts lower.
                Reply to any email or call your coordinator directly.
              </div>
            )}

            <textarea
              placeholder="Any additional feedback? (optional)"
              value={declineComment}
              onChange={(e) => setDeclineComment(e.target.value)}
              className="w-full border rounded-none p-3 text-[13px] mb-3 resize-none font-[var(--font-body)]"
              style={{
                borderColor: "rgba(44,62,45,0.2)",
                color: FOREST_BODY,
                backgroundColor: "#FFFBF7",
              }}
              rows={3}
            />

            {declineFormError && (
              <p className="text-[12px] mb-3" style={{ color: "#B42318" }}>
                {declineFormError}
              </p>
            )}

            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => {
                  setShowDeclineModal(false);
                  setDeclineFormError(null);
                }}
                className="flex-1 py-2.5 text-[11px] font-bold uppercase tracking-[0.12em] rounded-none border transition-opacity hover:opacity-80"
                style={{ borderColor: FOREST, color: FOREST }}
              >
                Go back
              </button>
              <button
                type="button"
                onClick={() => void handleQuoteDecline()}
                disabled={declineSubmitting}
                className="flex-1 py-2.5 text-[11px] font-bold uppercase tracking-[0.12em] rounded-none text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                style={{ backgroundColor: FOREST }}
              >
                {declineSubmitting ? "Submitting…" : "Submit"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════
   Sub-components (kept in same file for simplicity)
   ═══════════════════════════════════════════════════ */

const InclusionsShowcase = React.forwardRef<
  HTMLElement,
  {
    selectedTier: string | null;
    isResidential: boolean;
    residentialTierFeatures: Record<string, TierFeature[]>;
    truckPrimary: string | null;
    truckSecondary: string | null;
    crewSize: number | null;
    variant?: "residential" | "event" | "logistics";
    /** Custom / Other B2B vertical: neutral package icon instead of truck. */
    logisticsLeadPackage?: boolean;
    /** When set, loading/unloading row matches `factors_applied.b2b_handling_type`. */
    logisticsB2bHandling?: string | null;
    eventFeatures?: TierFeature[] | null;
    showEventSetupFeature?: boolean;
    /** Teardown/return inclusion only shows when the event has a return leg. */
    showEventTeardownFeature?: boolean;
    /** e.g. Truck: 20ft (+$150) from factors_applied */
    truckPricingNote?: string | null;
    /** Estate wine / Signature green shell, use cream ink, not WINE/forest on dark */
    premiumShellKind?: PremiumShellKind;
    /**
     * Logistics-only: `white_glove` uses the same delivery grid and hydration as standard
     * logistics, but skips the universal accountability row and any API `includes` merge.
     */
    logisticsClientPreset?: "standard" | "white_glove";
    /** White Glove sub-type: tailors the "includes" title/sub copy. */
    whiteGloveKind?: "delivery" | "service";
    /** Assembly auto-detection: when explicitly false, suppress disassembly/reassembly row. */
    assemblyRequired?: boolean | null;
    /**
     * Tier whose inclusions the residential "Your Move Includes" shows before
     * the client picks a tier. Defaults to "essential"; Essential-suppressed
     * quotes (4BR+, 5BR+, long distance) pass the lowest offered tier so the
     * base list never surfaces a package the client was never offered.
     */
    baseTierFallback?: string;
  }
>(function InclusionsShowcase(
  {
    selectedTier,
    isResidential,
    residentialTierFeatures,
    truckPrimary,
    truckSecondary,
    crewSize,
    variant = "residential",
    logisticsLeadPackage = false,
    logisticsB2bHandling = null,
    eventFeatures = null,
    showEventSetupFeature = false,
    showEventTeardownFeature = true,
    truckPricingNote = null,
    premiumShellKind = "none",
    logisticsClientPreset = "standard",
    whiteGloveKind = "delivery",
    assemblyRequired = null,
    baseTierFallback = "essential",
  },
  ref,
) {
  const INITIAL_VISIBLE = 6;
  const [expanded, setExpanded] = React.useState(false);

  const isWhiteGloveLogistics =
    variant === "logistics" && logisticsClientPreset === "white_glove";

  // Before the client picks a tier, the base "Your Move Includes" shows the
  // LOWEST offered tier's inclusions. Essential-suppressed quotes (4BR+, 5BR+,
  // long distance) have no Essential, so fall back to Signature (then Estate)
  // rather than a hardcoded "essential" that would surface inclusions for a
  // package the client was never offered.
  const tier = (
    isResidential ? (selectedTier ?? baseTierFallback) : "essential"
  ) as string;

  const truckLabel = truckPrimary
    ? truckSecondary
      ? `${TRUCK_LUXURY[truckPrimary] ?? truckPrimary} + support van`
      : (TRUCK_LUXURY[truckPrimary] ?? truckPrimary)
    : "Your dedicated moving truck";

  const logisticsVehicleTitle = truckPrimary
    ? truckSecondary
      ? `${LOGISTICS_VEHICLE_LABELS[truckPrimary] ?? truckPrimary} + support vehicle`
      : (LOGISTICS_VEHICLE_LABELS[truckPrimary] ??
        `Delivery vehicle (${truckPrimary})`)
    : "Dedicated delivery vehicle";

  const crewDesc = crewSize
    ? `${crewSize} licensed, insured, background-checked movers`
    : "Licensed, insured, background-checked movers";

  const logisticsCrewDesc = crewSize
    ? `${crewSize} licensed, insured logistics professionals`
    : "Licensed, insured logistics professionals";

  const baseFeatures =
    variant === "logistics"
      ? isWhiteGloveLogistics
        ? WHITE_GLOVE_INCLUSION_FEATURES
        : LOGISTICS_INCLUSION_FEATURES
      : variant === "event" && eventFeatures && eventFeatures.length > 0
        ? eventFeatures.filter(
            (feat) =>
              (feat.title !== "On-site setup and arrangement" ||
                showEventSetupFeature) &&
              (feat.title !== "Post-event teardown and return" ||
                showEventTeardownFeature),
          )
        : variant === "residential"
          ? getResolvedMoveIncludes(tier, truckLabel, crewSize, assemblyRequired)
          : (residentialTierFeatures[tier] ??
            residentialTierFeatures.essential);

  // Hydrate dynamic truck & crew entries (residential “Your Move Includes” is fully resolved in getResolvedMoveIncludes)
  const hydratedFeatures =
    variant === "event"
      ? baseFeatures.map((f) => ({ ...f }))
      : variant === "logistics"
        ? baseFeatures.map((f, i) => {
            // White Glove keeps its elevated static copy, only the crew count
            // is injected so it stays premium (no "cargo van"/"shipment").
            if (isWhiteGloveLogistics) {
              if (i === 1) {
                return {
                  ...f,
                  title: crewSize
                    ? `Professional crew of ${crewSize}`
                    : "Professional crew",
                };
              }
              return { ...f };
            }
            if (logisticsLeadPackage && i === 0) {
              return {
                ...f,
                title: "Right-sized vehicle for your shipment",
                desc: "Climate-controlled transport, assigned to this delivery",
              };
            }
            if (i === 0) {
              return {
                ...f,
                title: logisticsVehicleTitle,
                desc: "Climate-controlled transport, equipped for your shipment",
              };
            }
            if (i === 1) {
              return {
                ...f,
                title: crewSize
                  ? `Professional crew of ${crewSize}`
                  : "Professional crew",
                desc: logisticsCrewDesc,
              };
            }
            if (i === 3 && logisticsB2bHandling?.trim()) {
              const lu =
                getLogisticsLoadingUnloadingFeature(logisticsB2bHandling);
              return {
                ...f,
                title: lu.title,
                desc: lu.desc,
              };
            }
            return { ...f };
          })
        : variant === "residential"
          ? baseFeatures.map((f) => ({ ...f }))
          : baseFeatures.map((f, i) => {
              if (i === 0) return { ...f, title: truckLabel };
              if (i === 1) {
                return {
                  ...f,
                  title: crewSize
                    ? `Professional crew of ${crewSize}`
                    : "Professional crew",
                  desc: crewDesc,
                };
              }
              return f;
            });

  let allItems: TierFeature[] =
    variant === "logistics" && !isWhiteGloveLogistics
      ? mergeTierFeatureListsPreferLater(
          hydratedFeatures,
          UNIVERSAL_LOGISTICS_FEATURES,
        )
      : hydratedFeatures;
  const hasMore = allItems.length > INITIAL_VISIBLE;
  const visibleItems =
    expanded || !hasMore ? allItems : allItems.slice(0, INITIAL_VISIBLE);

  const sectionTitle =
    variant === "event"
      ? "What's Included"
      : isWhiteGloveLogistics
        ? whiteGloveKind === "service"
          ? "Your White Glove Service Includes"
          : "Your White Glove Delivery Includes"
        : variant === "logistics"
          ? "Your Delivery Includes"
          : "Your Move Includes";
  const sectionSub =
    variant === "event"
      ? "Event logistics, fully covered."
      : isWhiteGloveLogistics
        ? whiteGloveKind === "service"
          ? "Premium service, start to finish."
          : "Premium handling, start to finish."
        : variant === "logistics"
          ? "Commercial logistics, handled end to end."
          : "Every detail, handled.";

  const premiumInclusions = premiumShellKind !== "none";
  const inclusionInk = premiumShellInk(premiumShellKind);
  const inclusionBorder = premiumShellSectionBorderClass(premiumShellKind);
  const inclusionRule = premiumShellRuleRgba(premiumShellKind);

  return (
    <section
      ref={ref}
      className={`scroll-mt-24 mb-10 pt-6 border-t ${
        premiumInclusions ? inclusionBorder : "border-[var(--brd)]/30"
      } ${premiumInclusions ? "w-full min-w-0" : ""}`}
    >
      {/* Match tier row width on premium shell so the block is centered in the same column as cards */}
      <div
        className={
          premiumInclusions
            ? "mx-auto w-full max-w-6xl xl:max-w-[84rem] px-4 sm:px-6 md:px-8 box-border min-w-0"
            : "contents"
        }
      >
        <div className="text-center mb-6 max-w-xl mx-auto">
          <p
            className={`${QUOTE_EYEBROW_CLASS} mb-2`}
            style={{
              color:
                premiumInclusions && inclusionInk
                  ? inclusionInk.kicker
                  : FOREST_MUTED,
            }}
          >
            {isWhiteGloveLogistics
              ? "White glove"
              : variant === "logistics"
                ? "Delivery"
                : variant === "event"
                  ? "Event"
                  : "Move"}{" "}
            inclusions
          </p>
          <h2
            className={`${QUOTE_SECTION_H2_CLASS} mb-2`}
            style={{
              color:
                premiumInclusions && inclusionInk ? inclusionInk.primary : WINE,
            }}
          >
            {sectionTitle}
          </h2>
          <p
            className="text-[12px] leading-relaxed"
            style={{
              color:
                premiumInclusions && inclusionInk
                  ? inclusionInk.body
                  : FOREST_BODY,
            }}
          >
            {sectionSub}
          </p>
        </div>

        <hr
          className="border-0 h-px max-w-xs mx-auto mb-8"
          style={{
            backgroundColor: premiumInclusions ? inclusionRule : `${FOREST}12`,
          }}
        />

        {truckPricingNote ? (
          <p
            className="text-center text-[11px] font-semibold max-w-lg mx-auto mb-6 px-2"
            style={{
              color:
                premiumInclusions && inclusionInk
                  ? inclusionInk.primary
                  : FOREST,
            }}
          >
            {truckPricingNote}
          </p>
        ) : null}

        <div className="grid md:grid-cols-2 gap-x-6 md:gap-x-10 gap-y-4 min-w-0 max-w-4xl mx-auto w-full px-2 box-border">
          {visibleItems.map((item, i) => (
            <div
              key={i}
              className={
                premiumInclusions
                  ? "py-3 px-1 sm:px-2 md:px-3"
                  : "py-3 px-6 md:px-0.5"
              }
            >
              <div className="min-w-0">
                <p
                  className="text-[13px] font-semibold leading-snug"
                  style={{
                    color:
                      premiumInclusions && inclusionInk
                        ? inclusionInk.primary
                        : FOREST,
                  }}
                >
                  {item.title}
                </p>
                <p
                  className="text-[11px] mt-0.5 leading-snug"
                  style={{
                    color:
                      premiumInclusions && inclusionInk
                        ? inclusionInk.secondary
                        : FOREST_BODY,
                  }}
                >
                  {item.desc}
                </p>
              </div>
            </div>
          ))}
        </div>

        {hasMore && (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className={`flex w-fit mx-auto mt-6 items-center gap-2 ${QUOTE_EYEBROW_CLASS} py-1 transition-opacity hover:opacity-70`}
            style={{
              color:
                premiumInclusions && inclusionInk
                  ? inclusionInk.kicker
                  : FOREST,
            }}
          >
            {expanded ? "Show less" : `View all ${allItems.length} features`}
          </button>
        )}
      </div>
    </section>
  );
});

/* ═══════════════════════════════════════════════════
   Inventory Collapsible, Grouped by Room
   ═══════════════════════════════════════════════════ */

const INV_SERVICE_TYPES = new Set([
  "local_move",
  "long_distance",
  "office_move",
  "white_glove",
]);
const ROOM_TRUNCATE = 5;

const ROOM_ORDER = [
  "living_room",
  "primary_bedroom",
  "bedroom",
  "bedroom_2",
  "bedroom_3",
  "dining_room",
  "kitchen",
  "office",
  "kids",
  "outdoor",
  "garage",
  "specialty",
  "other",
];

const ROOM_LABELS: Record<string, string> = {
  living_room: "Living Room",
  primary_bedroom: "Primary Bedroom",
  bedroom: "Bedroom",
  bedroom_2: "Bedroom 2",
  bedroom_3: "Bedroom 3",
  dining_room: "Dining Room",
  kitchen: "Kitchen",
  office: "Office",
  kids: "Kids Room",
  outdoor: "Outdoor",
  garage: "Garage",
  specialty: "Specialty Items",
  other: "Other",
};

function getRoomLabel(room: string): string {
  return (
    ROOM_LABELS[room] ||
    room.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
  );
}

/** Inventory / walkthrough copy on Estate (wine) or Signature (green) shell */
function inventoryPalette(kind: PremiumShellKind) {
  const ink = premiumShellInk(kind);
  if (ink) {
    return {
      strong: ink.primary,
      body: ink.body,
      muted: ink.muted,
      borderSubtle: ink.borderSubtle,
      borderDash: ink.borderDash,
    };
  }
  return {
    strong: FOREST,
    body: FOREST_BODY,
    muted: FOREST_MUTED,
    borderSubtle: `${FOREST}10`,
    borderDash: `${FOREST}18`,
  };
}

interface InvItem {
  name: string;
  quantity: number;
  isSpecialty: boolean;
  note?: string;
  tags?: string[];
}
interface InvRoom {
  room: string;
  label: string;
  items: InvItem[];
}

function RoomSection({
  room,
  defaultOpen,
  premiumShellKind = "none",
}: {
  room: InvRoom;
  defaultOpen: boolean;
  premiumShellKind?: PremiumShellKind;
}) {
  const p = inventoryPalette(premiumShellKind);
  const [open, setOpen] = useState(defaultOpen);
  const [showAll, setShowAll] = useState(false);
  const visible = open
    ? showAll
      ? room.items
      : room.items.slice(0, ROOM_TRUNCATE)
    : [];
  const hasMore = room.items.length > ROOM_TRUNCATE;

  return (
    <div style={{ borderBottom: `1px solid ${p.borderSubtle}` }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center justify-between w-full py-2 text-left group"
      >
        <span className="text-[12px] font-bold" style={{ color: p.strong }}>
          {room.label}
        </span>
        <div className="flex items-center gap-2">
          <span
            className="text-[11px] font-semibold"
            style={{ color: p.muted }}
          >
            Qty
          </span>
          <ChevronDown
            className={`w-3 h-3 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
            style={{ color: p.muted }}
          />
        </div>
      </button>

      {open && (
        <div className="pb-1.5">
          {visible.map((item, i) => (
            <div
              key={i}
              className="flex items-start justify-between py-0.5 pl-2"
            >
              <div className="flex-1 min-w-0">
                <div className="flex items-center flex-wrap gap-1">
                  <span
                    className="text-[12px] leading-snug"
                    style={{ color: item.isSpecialty ? p.strong : p.body }}
                  >
                    {cleanItemName(item.name)}
                    {item.isSpecialty && (
                      <span
                        className="ml-1 text-[11px] font-semibold"
                        style={{ color: p.strong }}
                      >
                        (specialty handling)
                      </span>
                    )}
                  </span>
                  {item.tags?.map((code) => (
                    <span
                      key={code}
                      className="text-[9.5px] font-semibold uppercase tracking-wider rounded px-1.5 py-0.5"
                      style={{
                        color: p.strong,
                        border: `1px solid ${p.borderSubtle}`,
                        backgroundColor: `${p.strong}08`,
                      }}
                    >
                      {itemTagLabel(code)}
                    </span>
                  ))}
                </div>
                {item.note && (
                  <div
                    className="text-[11px] italic leading-snug mt-0.5"
                    style={{ color: p.muted }}
                  >
                    {item.note}
                  </div>
                )}
              </div>
              <span
                className="text-[12px] font-semibold shrink-0 ml-4"
                style={{ color: p.strong }}
              >
                {item.quantity}
              </span>
            </div>
          ))}
          {hasMore && (
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              className="mt-1 pl-2 text-[11px] font-semibold"
              style={{ color: p.strong }}
            >
              {showAll
                ? "Show less"
                : `Show ${room.items.length - ROOM_TRUNCATE} more items`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function WalkthroughDetails({
  quote,
  embedded = false,
  premiumShellKind = "none",
}: {
  quote: Quote;
  /** Used under a parent “Your inventory” heading, no duplicate title or top rule */
  embedded?: boolean;
  premiumShellKind?: PremiumShellKind;
}) {
  const p = inventoryPalette(premiumShellKind);
  const fmtDate = quote.walkthrough_date
    ? formatPlatformDisplay(new Date(quote.walkthrough_date + "T12:00:00"), {
        month: "long",
        day: "numeric",
      })
    : null;

  const body = (
    <div className="space-y-1 pl-1">
      {fmtDate && (
        <p className="text-[11px]" style={{ color: p.body }}>
          A pre-move walkthrough was conducted on{" "}
          <span className="font-semibold" style={{ color: p.strong }}>
            {fmtDate}
          </span>
          . Your quote is based on the walkthrough assessment.
        </p>
      )}
      {quote.move_size && (
        <p className="text-[11px]" style={{ color: p.body }}>
          Move Size:{" "}
          <span className="font-semibold" style={{ color: p.strong }}>
            {MOVE_SIZE_LABELS[quote.move_size] ??
              getDisplayLabel(quote.move_size)}
          </span>
        </p>
      )}
      {quote.walkthrough_special_items && (
        <p className="text-[11px]" style={{ color: p.body }}>
          Special Items Noted:{" "}
          <span className="font-semibold" style={{ color: p.strong }}>
            <SafeText fallback="See your coordinator for details.">
              {quote.walkthrough_special_items}
            </SafeText>
          </span>
        </p>
      )}
      {quote.walkthrough_notes && (
        <p className="text-[11px] mt-1" style={{ color: p.body }}>
          <SafeText fallback="Notes from your walkthrough are available from your coordinator.">
            {quote.walkthrough_notes}
          </SafeText>
        </p>
      )}
    </div>
  );

  if (embedded) {
    return body;
  }

  return (
    <div
      className="mt-2 pt-2"
      style={{ borderTop: `1px dashed ${p.borderDash}` }}
    >
      <p className="text-[12px] font-bold mb-2" style={{ color: p.strong }}>
        Your Move Details
      </p>
      {body}
    </div>
  );
}

function InventoryCollapsible({
  quote,
  selectedAddons,
  selectedTier,
  omitOuterChrome = false,
  premiumShellKind = "none",
}: {
  quote: Quote;
  selectedAddons?: Map<string, AddonSelection>;
  /** Client's chosen tier; falls back to the quote's selected/recommended tier. */
  selectedTier?: string | null;
  /** Parent supplies section border + “Your inventory” label */
  omitOuterChrome?: boolean;
  premiumShellKind?: PremiumShellKind;
}) {
  if (!INV_SERVICE_TYPES.has(quote.service_type)) return null;

  const p = inventoryPalette(premiumShellKind);

  // Walkthrough-based quote: show walkthrough details instead
  if (quote.walkthrough_based) {
    return (
      <WalkthroughDetails
        quote={quote}
        embedded={omitOuterChrome}
        premiumShellKind={premiumShellKind}
      />
    );
  }

  const rawItems = (quote.inventory_items ?? []) as {
    name?: string;
    slug?: string;
    quantity?: number;
    room?: string;
    weight_score?: number;
    weightNote?: string;
    tags?: unknown;
  }[];
  const boxCount = quote.client_box_count ?? 0;
  const itemCount = rawItems.reduce((s, i) => s + (i.quantity ?? 1), 0);
  if (itemCount === 0 && boxCount === 0) {
    const emptyCopy = (
      <p className="text-[12px] leading-relaxed" style={{ color: p.body }}>
        No room-by-room inventory is listed on this quote yet. Your coordinator
        can add or update items anytime.
      </p>
    );
    if (omitOuterChrome) {
      return emptyCopy;
    }
    return (
      <div
        className="mt-2 pt-2"
        style={{ borderTop: `1px dashed ${p.borderDash}` }}
      >
        <p
          className="text-[13px] font-semibold tracking-tight mb-2"
          style={{ color: p.strong }}
        >
          Your inventory
        </p>
        {emptyCopy}
      </div>
    );
  }

  // Group items by room
  const roomMap: Record<string, InvItem[]> = {};
  for (const item of rawItems) {
    const room = item.room || "other";
    const name = cleanItemName((item.name || item.slug || "Item").trim());
    const isSpecialty = room === "specialty" || (item.weight_score ?? 0) >= 10;
    const note =
      typeof item.weightNote === "string" && item.weightNote.trim()
        ? item.weightNote.trim()
        : undefined;
    const tags = normalizeItemTags(item.tags);
    if (!roomMap[room]) roomMap[room] = [];
    roomMap[room]!.push({
      name,
      quantity: item.quantity ?? 1,
      isSpecialty,
      ...(note ? { note } : {}),
      ...(tags.length > 0 ? { tags } : {}),
    });
  }

  // Sort rooms by ROOM_ORDER
  const rooms: InvRoom[] = Object.keys(roomMap)
    .sort((a, b) => {
      const ai = ROOM_ORDER.indexOf(a);
      const bi = ROOM_ORDER.indexOf(b);
      if (ai === -1 && bi === -1) return a.localeCompare(b);
      if (ai === -1) return 1;
      if (bi === -1) return -1;
      return ai - bi;
    })
    .map((room) => ({
      room,
      label: getRoomLabel(room),
      items: roomMap[room]!,
    }));

  const isLargeMove = itemCount >= 50 || rooms.length >= 5;

  const labelParts: string[] = [];
  if (itemCount > 0)
    labelParts.push(`${itemCount} item${itemCount === 1 ? "" : "s"}`);
  if (boxCount > 0)
    labelParts.push(`${boxCount} box${boxCount === 1 ? "" : "es"}`);

  const listBody = (
    <>
      {!omitOuterChrome && (
        <p
          className="text-[13px] font-semibold tracking-tight mb-2"
          style={{ color: p.strong }}
        >
          Your inventory
        </p>
      )}
      {isLargeMove && (
        <p className="text-[11px] mb-2" style={{ color: p.body }}>
          {labelParts.join(" + ")}
        </p>
      )}

      {/* Boxes row */}
      {boxCount > 0 && (
        <div
          className="mb-1"
          style={{ borderBottom: `1px solid ${p.borderSubtle}` }}
        >
          <div className="flex items-center justify-between py-1.5">
            <span className="text-[12px] font-bold" style={{ color: p.strong }}>
              Containers / Boxes / Bins
            </span>
            <span
              className="text-[11px] font-semibold"
              style={{ color: p.muted }}
            >
              Qty
            </span>
          </div>
          <div className="flex items-center justify-between py-0.5 pl-2 pb-1.5">
            <span className="text-[12px]" style={{ color: p.body }}>
              {(() => {
                const packingSelected = selectedAddons
                  ? [...selectedAddons.values()].some(
                      (s) => s.slug === "packing_materials",
                    )
                  : false;
                // Estate includes complete professional packing and materials
                // by definition (the packing add-on is baked in, not selectable),
                // so the boxes are Yugo-packed regardless of the add-on flag.
                const effectiveTier = String(
                  selectedTier ??
                    (quote as { selected_tier?: string | null }).selected_tier ??
                    (quote as { recommended_tier?: string | null }).recommended_tier ??
                    "",
                ).toLowerCase();
                const packingIncludedInTier = effectiveTier === "estate";
                return packingSelected || packingIncludedInTier
                  ? "Boxes packed & supplied by Yugo"
                  : "Boxes packed & supplied by owner";
              })()}
            </span>
            <span
              className="text-[12px] font-semibold ml-4"
              style={{ color: p.strong }}
            >
              {boxCount}
            </span>
          </div>
        </div>
      )}

      {/* Room sections */}
      <div>
        {rooms.map((room, i) => (
          <RoomSection
            key={room.room}
            room={room}
            defaultOpen={!isLargeMove || i < 2}
            premiumShellKind={premiumShellKind}
          />
        ))}
      </div>

      {/* Total */}
      <div className="mt-1.5 flex items-center justify-between">
        <span className="text-[11px] font-semibold" style={{ color: p.body }}>
          Total: {labelParts.join(" + ")}
        </span>
      </div>

      <p className="text-[11px] mt-2 leading-relaxed" style={{ color: p.body }}>
        Not right? Contact your coordinator to update.
      </p>
    </>
  );

  if (omitOuterChrome) {
    return listBody;
  }

  return (
    <div
      className="mt-2 pt-2"
      style={{ borderTop: `1px dashed ${p.borderDash}` }}
    >
      {listBody}
    </div>
  );
}

/* ═══════════════════════════════════════════════════
   Confirm Details Section (Step 4)
   ═══════════════════════════════════════════════════ */

function ConfirmDetailsSection({
  quote,
  selectedTier,
  packageLabel,
  contractAddonsList,
  addonTotal,
  valuationUpgradeSelected,
  includedValuation,
  selectedAddons,
  pickupRows,
  dropoffRows,
  premiumShellKind = "none",
  tax = 0,
  grandTotal = 0,
  deposit = 0,
  totalBeforeTax = 0,
  referralDiscountAmt = 0,
  basePrice = 0,
  valuationCost = 0,
  hideEstateScheduleSummary = false,
}: {
  quote: Quote;
  selectedTier: string;
  packageLabel: string;
  contractAddonsList: ContractAddon[];
  addonTotal: number;
  valuationUpgradeSelected: boolean;
  includedValuation: string;
  selectedAddons: Map<string, AddonSelection>;
  pickupRows: { address: string; access: string | null }[];
  dropoffRows: { address: string; access: string | null }[];
  premiumShellKind?: PremiumShellKind;
  tax?: number;
  grandTotal?: number;
  deposit?: number;
  totalBeforeTax?: number;
  referralDiscountAmt?: number;
  basePrice?: number;
  valuationCost?: number;
  /** When a DB-backed move project timeline is shown above, hide legacy estate lines. */
  hideEstateScheduleSummary?: boolean;
}) {
  const premiumChrome = premiumShellKind !== "none";
  const shellText = premiumShellInk(premiumShellKind);
  const premiumBorder = premiumShellSectionBorderClass(premiumShellKind);
  const confirmHairlineBorder =
    premiumShellKind === "wine"
      ? "border-[#66143D]/30"
      : premiumShellKind === "signature"
        ? "border-[#4A6B52]/35"
        : "border-[#2C3E2D]/15";
  const confirmSubtleDivider =
    premiumShellKind === "wine"
      ? "border-[#66143D]/20"
      : premiumShellKind === "signature"
        ? "border-[#4A6B52]/28"
        : "border-[#2C3E2D]/12";
  const protectionKey = valuationUpgradeSelected
    ? selectedTier === "essential"
      ? "enhanced"
      : selectedTier === "signature"
        ? "full_replacement"
        : includedValuation
    : includedValuation;
  const protectionLabel =
    VALUATION_TIER_LABELS[protectionKey] ??
    getDisplayLabel(includedValuation, "valuation");
  // Floor the truck label here as well, ConfirmDetailsSection renders
  // the "Your Team" summary the client confirms before reserving, so the
  // Sprinter-on-3BR display safety net must apply here too. Uses the
  // module-level flooredTruckLabel helper which mirrors the engine floor.
  const truckLine = flooredTruckLabel(
    quote.truck_primary,
    quote.move_size,
    quote.truck_secondary,
  );
  const faConfirm = quote.factors_applied as Record<string, unknown> | null;
  const truckPricingLine: string | null = null;
  const moveSummarySegments: { key: string; node: React.ReactNode }[] = [
    {
      key: "plan",
      node: (
        <span>
          <strong>Plan:</strong> {packageLabel}
        </span>
      ),
    },
    {
      key: "crew",
      node: (
        <span>
          <strong>Crew:</strong>{" "}
          {(() => {
            // Inline crew floor mirrors CREW_FLOOR_BY_MOVE_SIZE in the
            // parent QuotePageClient, old quotes with est_crew_size=3
            // on a 3BR surface here too. See crew-and-truck-minimums.ts.
            const stored = quote.est_crew_size;
            const flr: Record<string, number> = {
              studio: 2, partial: 2, "1br": 2, "2br": 2,
              "3br": 4, "4br": 4, "5br_plus": 5,
            };
            const f = flr[String(quote.move_size ?? "").toLowerCase()] ?? 3;
            const n = typeof stored === "number" ? Math.max(f, stored) : f;
            return n;
          })()}{" "}
          professional movers
        </span>
      ),
    },
    {
      key: "truck",
      node: (
        <span>
          <strong>Truck:</strong> {truckLine}
        </span>
      ),
    },
  ];
  if (truckPricingLine) {
    moveSummarySegments.push({
      key: "pricing",
      node: (
        <span
          className="text-[12px]"
          style={{ color: premiumChrome ? shellText!.body : FOREST_BODY }}
        >
          <strong>Pricing:</strong> {truckPricingLine}
        </span>
      ),
    });
  }
  moveSummarySegments.push({
    key: "protection",
    node: (
      <span>
        <strong>Protection:</strong> {protectionLabel}
      </span>
    ),
  });

  const ink = premiumChrome ? shellText!.primary : FOREST;
  const inkBody = premiumChrome ? shellText!.body : FOREST_BODY;
  const inkMuted = premiumChrome ? shellText!.muted : FOREST_MUTED;
  const inkRule = premiumChrome
    ? premiumShellRuleRgba(premiumShellKind)
    : `${FOREST}18`;
  const inkHair = premiumChrome ? shellText!.hairline : `${FOREST}22`;
  const taxableSubtotal = Math.max(0, totalBeforeTax - referralDiscountAmt);
  const balanceDue = Math.max(0, grandTotal - deposit);

  const fromRow = pickupRows[0];
  const toRow = dropoffRows[0];

  const moveSizeAndRouteSummary = (() => {
    const parts: string[] = [];
    const ms = quote.move_size?.trim();
    if (ms) {
      parts.push(MOVE_SIZE_LABELS[ms] ?? getDisplayLabel(ms));
    }
    if (quote.distance_km != null) {
      let segment = `${quote.distance_km} km`;
      if (quote.drive_time_min != null)
        segment += ` · ~${quote.drive_time_min} min`;
      parts.push(segment);
    }
    return parts.length > 0 ? parts.join(" · ") : null;
  })();

  return (
    <div
      className={`mb-6 ${premiumChrome ? "max-w-3xl mx-auto px-6 md:px-12" : ""}`}
    >
      {premiumChrome ? (
        <>
          <p
            className="text-sm uppercase tracking-[0.2em] mb-2 font-semibold"
            style={{ color: shellText!.kicker }}
          >
            Reserve
          </p>
          <h2
            className="text-3xl font-serif mb-8"
            style={{ color: shellText!.primary }}
          >
            Review Your Move
          </h2>
          <div className="space-y-8">
            <div className="grid md:grid-cols-2 gap-8">
              <div>
                <p
                  className="text-xs uppercase tracking-wider mb-1 font-semibold"
                  style={{ color: shellText!.muted }}
                >
                  Date
                </p>
                <p
                  className="text-lg font-serif"
                  style={{ color: shellText!.primary }}
                >
                  {fmtDate(quote.move_date)}
                </p>
                <p
                  className="text-sm mt-2"
                  style={{ color: shellText!.secondary }}
                >
                  Arrival:{" "}
                  {quoteArrivalTimeWindowLabel(quote) ??
                    "To be confirmed with you"}
                </p>
                {moveSizeAndRouteSummary ? (
                  <p
                    className="text-sm mt-2"
                    style={{ color: shellText!.secondary }}
                  >
                    {moveSizeAndRouteSummary}
                  </p>
                ) : null}
              </div>
              <div>
                <p
                  className="text-xs uppercase tracking-wider mb-1 font-semibold"
                  style={{ color: shellText!.muted }}
                >
                  Your Plan
                </p>
                <p
                  className="text-lg font-serif"
                  style={{ color: shellText!.primary }}
                >
                  {packageLabel}
                </p>
              </div>
            </div>
            {fromRow ? (
              <div className={`border-t pt-6 ${confirmHairlineBorder}`}>
                <p
                  className="text-xs uppercase tracking-wider mb-3 font-semibold"
                  style={{ color: shellText!.muted }}
                >
                  From
                </p>
                <p className="text-lg" style={{ color: shellText!.primary }}>
                  {formatAddressForDisplay(fromRow.address)}
                </p>
                {accessLabel(fromRow.access) ? (
                  <p
                    className="text-sm mt-1"
                    style={{ color: shellText!.secondary }}
                  >
                    Access: {accessLabel(fromRow.access)}
                  </p>
                ) : null}
                {pickupRows.length > 1 ? (
                  <p
                    className="text-[11px] mt-2"
                    style={{ color: shellText!.muted }}
                  >
                    +{pickupRows.length - 1} additional pickup location
                    {pickupRows.length > 2 ? "s" : ""}
                  </p>
                ) : null}
              </div>
            ) : null}
            {toRow ? (
              <div className={`border-t pt-6 ${confirmHairlineBorder}`}>
                <p
                  className="text-xs uppercase tracking-wider mb-3 font-semibold"
                  style={{ color: shellText!.muted }}
                >
                  To
                </p>
                <p className="text-lg" style={{ color: shellText!.primary }}>
                  {formatAddressForDisplay(toRow.address)}
                </p>
                {accessLabel(toRow.access) ? (
                  <p
                    className="text-sm mt-1"
                    style={{ color: shellText!.secondary }}
                  >
                    Access: {accessLabel(toRow.access)}
                  </p>
                ) : null}
              </div>
            ) : null}
            <div className={`border-t pt-6 ${confirmHairlineBorder}`}>
              <p
                className="text-xs uppercase tracking-wider mb-3 font-semibold"
                style={{ color: shellText!.muted }}
              >
                Your Team
              </p>
              <p style={{ color: shellText!.primary }}>
                {(() => {
                  // Inline floor, see comment in moveSummarySegments above.
                  const stored = quote.est_crew_size;
                  const flr: Record<string, number> = {
                    studio: 2, partial: 2, "1br": 2, "2br": 2,
                    "3br": 4, "4br": 4, "5br_plus": 5,
                  };
                  const f = flr[String(quote.move_size ?? "").toLowerCase()] ?? 3;
                  return typeof stored === "number" ? Math.max(f, stored) : f;
                })()}{" "}
                professional movers
              </p>
              <p className="text-sm" style={{ color: shellText!.secondary }}>
                {truckLine}
              </p>
              <p className="text-sm" style={{ color: shellText!.secondary }}>
                {protectionLabel}
              </p>
            </div>
            <div className={`border-t pt-6 ${confirmHairlineBorder}`}>
              <p
                className="text-xs uppercase tracking-wider mb-3 font-semibold"
                style={{ color: shellText!.muted }}
              >
                Investment
              </p>
              <div className="space-y-2">
                <div
                  className="flex justify-between"
                  style={{ color: shellText!.primary }}
                >
                  <span>{packageLabel}</span>
                  <span className="tabular-nums text-[14px] [font-family:var(--font-body)]">
                    {fmtPrice(basePrice)}
                  </span>
                </div>
                {addonTotal > 0 ? (
                  <div
                    className="flex justify-between text-sm"
                    style={{ color: shellText!.secondary }}
                  >
                    <span>Add-ons</span>
                    <span className="tabular-nums">{fmtPrice(addonTotal)}</span>
                  </div>
                ) : null}
                {valuationCost > 0 ? (
                  <div
                    className="flex justify-between text-sm"
                    style={{ color: shellText!.secondary }}
                  >
                    <span>Protection & declarations</span>
                    <span className="tabular-nums">
                      {fmtPrice(valuationCost)}
                    </span>
                  </div>
                ) : null}
                {referralDiscountAmt > 0 ? (
                  <div
                    className="flex justify-between text-sm"
                    style={{ color: shellText!.secondary }}
                  >
                    <span>Referral discount</span>
                    <span className="tabular-nums">
                      −{fmtPrice(referralDiscountAmt)}
                    </span>
                  </div>
                ) : null}
                <div
                  className="flex justify-between text-sm"
                  style={{ color: shellText!.body }}
                >
                  <span>Subtotal (before HST)</span>
                  <span className="tabular-nums">
                    {fmtPrice(taxableSubtotal)}
                  </span>
                </div>
                <div
                  className="flex justify-between text-sm"
                  style={{ color: shellText!.body }}
                >
                  <span>HST (13%)</span>
                  <span className="tabular-nums">{fmtPrice(tax)}</span>
                </div>
                <div
                  className={`flex justify-between text-lg font-serif pt-2 border-t ${confirmSubtleDivider}`}
                  style={{ color: shellText!.primary }}
                >
                  <span>Total</span>
                  <span className="tabular-nums">{fmtPrice(grandTotal)}</span>
                </div>
              </div>
              <div
                className={`mt-4 p-3 rounded-lg border ${
                  premiumShellKind === "signature"
                    ? "border-[#B8D4BE]/35 bg-[#3A5C40]/28"
                    : "border-[#F0D8E2]/35 bg-[#66143D]/35"
                }`}
              >
                <p className="text-sm" style={{ color: shellText!.primary }}>
                  Deposit to reserve:{" "}
                  <span className="text-[14px] [font-family:var(--font-body)]">
                    {fmtPrice(deposit)}
                  </span>
                </p>
                <p
                  className="text-xs mt-1"
                  style={{ color: shellText!.secondary }}
                >
                  Balance of {fmtPrice(balanceDue)} due 48 hours before your
                  move
                </p>
              </div>
            </div>
          </div>
        </>
      ) : (
        <h2
          className={`${QUOTE_SECTION_H2_CLASS} mb-6 text-center`}
          style={{ color: WINE }}
        >
          Confirm Your Move
        </h2>
      )}
      <div className="space-y-6">
        {!premiumChrome ? (
          <>
            <p
              className={`${QUOTE_EYEBROW_CLASS} mb-2`}
              style={{ color: inkMuted }}
            >
              Move details
            </p>
            <div className="space-y-1 text-[13px]" style={{ color: ink }}>
              <div className="flex flex-nowrap items-center justify-center gap-0 overflow-x-auto pb-0.5 [scrollbar-width:thin] text-center">
                <span className="shrink-0 px-2 sm:px-3">
                  <strong>Date:</strong> {fmtDate(quote.move_date)}
                </span>
                <span
                  aria-hidden
                  className="w-px h-3.5 shrink-0 self-center mx-2 sm:mx-3 rounded-full"
                  style={{ backgroundColor: inkHair }}
                />
                <span className="shrink-0 px-2 sm:px-3 text-left sm:text-center min-w-0">
                  <strong>Arrival time window:</strong>{" "}
                  {quoteArrivalTimeWindowLabel(quote) ??
                    "To be confirmed with you"}
                </span>
              </div>
              {moveSizeAndRouteSummary ? (
                <p
                  className="text-center text-[12px] mt-1 w-full"
                  style={{ color: inkBody }}
                >
                  {moveSizeAndRouteSummary}
                </p>
              ) : null}
              <div className="space-y-1.5">
                <p
                  className="font-semibold text-[11px] uppercase tracking-wide"
                  style={{ color: inkBody }}
                >
                  Pickup locations
                </p>
                <ul className="space-y-1 pl-0 list-none">
                  {pickupRows.map((row, i) => (
                    <li key={i}>
                      <span>
                        {formatAddressForDisplay(row.address)}
                        {accessLabel(row.access) ? (
                          <span
                            className="block text-[11px] mt-0.5"
                            style={{ color: inkBody }}
                          >
                            Access: {accessLabel(row.access)}
                          </span>
                        ) : null}
                      </span>
                    </li>
                  ))}
                </ul>
                {pickupRows.length > 1 && (
                  <p className="text-[11px]" style={{ color: inkBody }}>
                    {pickupRows.length} pickup locations, crew will visit each
                    stop.
                  </p>
                )}
              </div>
              <div className="space-y-1.5 pt-1">
                <p
                  className="font-semibold text-[11px] uppercase tracking-wide"
                  style={{ color: inkBody }}
                >
                  Destination
                </p>
                <ul className="space-y-1 pl-0 list-none">
                  {dropoffRows.map((row, i) => (
                    <li key={i}>
                      <span>
                        {formatAddressForDisplay(row.address)}
                        {accessLabel(row.access) ? (
                          <span
                            className="block text-[11px] mt-0.5"
                            style={{ color: inkBody }}
                          >
                            Access: {accessLabel(row.access)}
                          </span>
                        ) : null}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
              {selectedTier === "estate" &&
                !hideEstateScheduleSummary &&
                !(
                  Array.isArray(faConfirm?.move_scope_client_day_lines) &&
                  (faConfirm!.move_scope_client_day_lines as unknown[]).length >
                    0
                ) &&
                (() => {
                  // Re-derive the Estate schedule lines client-side from
                  // move_size + inventory_score. The stored
                  // factors_applied.estate_schedule_lines is baked at quote-
                  // generate time and won't reflect new crew/truck minimums
                  // for quotes generated before the floor fix. Recomputing
                  // here means an old quote with "3 movers" on a 3BR
                  // automatically renders as "4 movers" once the floors
                  // updated. calculateEstateDays already applies the
                  // floors via applyMinimums().
                  const moveSize = String(quote.move_size ?? "").toLowerCase();
                  // inventory_score is on the row but not in the typed
                  // Quote shape, cast to read it without widening the
                  // type for one consumer.
                  const invScore =
                    typeof (quote as unknown as { inventory_score?: number })
                      .inventory_score === "number"
                      ? (quote as unknown as { inventory_score: number })
                          .inventory_score
                      : 0;
                  const livePlan = calculateEstateDays(moveSize, invScore);
                  if ((livePlan.days ?? 0) <= 1) return null;

                  // Truck label uses an inline floor (flooredTruckPrimary
                  // lives in the parent QuotePageClient scope, not here in
                  // ConfirmDetailsSection). Mirrors TRUCK_FLOOR_BY_MOVE_SIZE
                  // in the parent.
                  const ESTATE_SCHEDULE_TRUCK_LABELS: Record<string, string> = {
                    sprinter: "Extended Sprinter van",
                    "16ft": "16ft fully equipped truck",
                    "20ft": "20ft dedicated moving truck",
                    "24ft": "24ft full-size moving truck",
                    "26ft": "26ft maximum-capacity truck",
                  };
                  const inlineTruckFloor: Record<string, string> = {
                    studio: "sprinter", partial: "sprinter", "1br": "sprinter",
                    "2br": "16ft", "3br": "24ft", "4br": "24ft",
                    "5br_plus": "26ft",
                  };
                  const inlineFloorKey =
                    inlineTruckFloor[moveSize] ?? "16ft";
                  const truckRank = ["sprinter", "16ft", "20ft", "24ft", "26ft"];
                  const storedTruck = quote.truck_primary;
                  const storedIdx = storedTruck
                    ? truckRank.indexOf(storedTruck)
                    : -1;
                  const floorIdx = truckRank.indexOf(inlineFloorKey);
                  const flooredKey =
                    storedIdx === -1 || storedIdx < floorIdx
                      ? inlineFloorKey
                      : (storedTruck as string);
                  const truckLabel =
                    ESTATE_SCHEDULE_TRUCK_LABELS[flooredKey] ??
                    "dedicated moving truck";

                  const liveLines = buildEstateScheduleLines(
                    livePlan,
                    quote.move_date ?? "",
                    truckLabel,
                  );
                  const liveHead = estateScheduleHeadline(livePlan);
                  if (!liveLines.length || !liveHead.trim()) return null;
                  return (
                    <div
                      className="my-4 pt-4 border-t-2 text-center max-w-xl mx-auto"
                      style={{ borderColor: ink }}
                    >
                      <Calendar
                        className="w-4 h-4 shrink-0 mx-auto mb-2"
                        style={{ color: inkMuted }}
                        weight="duotone"
                        aria-hidden
                      />
                      <div className="min-w-0 space-y-2.5">
                        <p
                          className={`${QUOTE_EYEBROW_CLASS}`}
                          style={{ color: inkMuted }}
                        >
                          Schedule overview
                        </p>
                        <p
                          className="text-[13px] font-semibold leading-snug tracking-tight"
                          style={{ color: ink }}
                        >
                          {liveHead.trim()}
                        </p>
                        <div className="space-y-2.5 text-left max-w-md mx-auto">
                          {liveLines.map((ln, i) => (
                            <p
                              key={i}
                              className="text-[12px] leading-relaxed pl-3 border-l-2"
                              style={{
                                borderColor: premiumChrome
                                  ? "rgba(102,20,61,0.55)"
                                  : `${FOREST}45`,
                                color: ink,
                              }}
                            >
                              {ln}
                            </p>
                          ))}
                        </div>
                        <p
                          className="text-[12px] leading-snug pt-0.5"
                          style={{ color: inkBody }}
                        >
                          Pack day is usually the day before your move unless
                          your coordinator sets a different plan.
                        </p>
                      </div>
                    </div>
                  );
                })()}
              {quote.service_type === "local_move" &&
                Array.isArray(faConfirm?.move_scope_client_day_lines) &&
                (faConfirm.move_scope_client_day_lines as unknown[]).length >
                  1 && (
                  <div
                    className="my-4 pt-4 border-t-2 text-center max-w-xl mx-auto"
                    style={{ borderColor: ink }}
                  >
                    <Calendar
                      className="w-4 h-4 shrink-0 mx-auto mb-2"
                      style={{ color: inkMuted }}
                      weight="duotone"
                      aria-hidden
                    />
                    <div className="min-w-0 space-y-2.5">
                      <p
                        className={`${QUOTE_EYEBROW_CLASS}`}
                        style={{ color: inkMuted }}
                      >
                        Your schedule
                      </p>
                      {typeof faConfirm.move_scope_client_service_label ===
                        "string" &&
                      String(
                        faConfirm.move_scope_client_service_label,
                      ).trim() ? (
                        <p
                          className="text-[13px] font-semibold leading-snug tracking-tight"
                          style={{ color: ink }}
                        >
                          {String(
                            faConfirm.move_scope_client_service_label,
                          ).trim()}
                        </p>
                      ) : typeof faConfirm?.move_scope_effective_days ===
                        "number" ? (
                        <p
                          className="text-[13px] font-semibold leading-snug tracking-tight"
                          style={{ color: ink }}
                        >
                          {Number(faConfirm.move_scope_effective_days)}-day plan
                        </p>
                      ) : null}
                      <div className="space-y-2.5 text-left max-w-md mx-auto">
                        {(
                          faConfirm.move_scope_client_day_lines as string[]
                        ).map((ln, i) => (
                          <p
                            key={i}
                            className="text-[12px] leading-relaxed pl-3 border-l-2"
                            style={{
                              borderColor: premiumChrome
                                ? "rgba(102,20,61,0.55)"
                                : `${FOREST}45`,
                              color: ink,
                            }}
                          >
                            {ln}
                          </p>
                        ))}
                      </div>
                      <p
                        className="text-[12px] leading-snug pt-0.5 max-w-md mx-auto"
                        style={{ color: inkBody }}
                      >
                        Your coordinator finalizes timing on booking. Packing
                        and move days usually run on adjacent calendar days
                        unless your planner sets otherwise.
                      </p>
                    </div>
                  </div>
                )}
            </div>

            <hr
              className="border-0 h-px w-full my-5 max-w-md mx-auto"
              style={{ backgroundColor: inkRule }}
              aria-hidden
            />

            <div
              className="flex flex-nowrap items-stretch justify-center gap-0 overflow-x-auto pb-0.5 [scrollbar-width:thin] text-[13px] text-center max-w-full mx-auto"
              style={{ color: ink }}
            >
              {moveSummarySegments.map((seg, i) => (
                <Fragment key={seg.key}>
                  {i > 0 ? (
                    <span
                      aria-hidden
                      className="w-px shrink-0 self-stretch min-h-[2.75rem] max-h-none my-0.5 mx-2 sm:mx-3"
                      style={{ backgroundColor: inkHair }}
                    />
                  ) : null}
                  <span className="shrink-0 flex items-center px-2 sm:px-3 min-w-0 text-left sm:text-center">
                    {seg.node}
                  </span>
                </Fragment>
              ))}
            </div>

            <div
              className="max-w-md mx-auto w-full border-t pt-5 mt-5 space-y-2"
              style={{ borderColor: inkRule }}
            >
              <p
                className={`${QUOTE_EYEBROW_CLASS} mb-1 text-center`}
                style={{ color: inkMuted }}
              >
                Investment
              </p>
              <div className="space-y-2 text-[13px]" style={{ color: ink }}>
                <div className="flex justify-between gap-4">
                  <span>{packageLabel}</span>
                  <span className="tabular-nums font-semibold shrink-0">
                    {fmtPrice(basePrice)}
                  </span>
                </div>
                {addonTotal > 0 ? (
                  <div
                    className="flex justify-between gap-4 text-[12px]"
                    style={{ color: inkBody }}
                  >
                    <span>Add-ons</span>
                    <span className="tabular-nums">{fmtPrice(addonTotal)}</span>
                  </div>
                ) : null}
                {valuationCost > 0 ? (
                  <div
                    className="flex justify-between gap-4 text-[12px]"
                    style={{ color: inkBody }}
                  >
                    <span>Protection & declarations</span>
                    <span className="tabular-nums">
                      {fmtPrice(valuationCost)}
                    </span>
                  </div>
                ) : null}
                {referralDiscountAmt > 0 ? (
                  <div
                    className="flex justify-between gap-4 text-[12px]"
                    style={{ color: inkBody }}
                  >
                    <span>Referral discount</span>
                    <span className="tabular-nums">
                      −{fmtPrice(referralDiscountAmt)}
                    </span>
                  </div>
                ) : null}
                <div
                  className="flex justify-between gap-4 text-[12px]"
                  style={{ color: inkBody }}
                >
                  <span>Subtotal (before HST)</span>
                  <span className="tabular-nums">
                    {fmtPrice(taxableSubtotal)}
                  </span>
                </div>
                <div
                  className="flex justify-between gap-4 text-[12px]"
                  style={{ color: inkBody }}
                >
                  <span>HST (13%)</span>
                  <span className="tabular-nums">{fmtPrice(tax)}</span>
                </div>
                <div
                  className={`flex justify-between gap-4 text-base font-semibold pt-2 border-t ${confirmSubtleDivider}`}
                  style={{ color: ink }}
                >
                  <span>Total</span>
                  <span className="tabular-nums">{fmtPrice(grandTotal)}</span>
                </div>
              </div>
              <div
                className="mt-4 p-3 rounded-none border"
                style={{
                  borderColor: `${FOREST}22`,
                  backgroundColor: "rgba(244, 250, 245, 0.65)",
                }}
              >
                <p className="text-[13px] font-medium" style={{ color: ink }}>
                  Deposit to reserve:{" "}
                  <span className="tabular-nums">{fmtPrice(deposit)}</span>
                </p>
                <p className="text-[11px] mt-1" style={{ color: inkBody }}>
                  Balance of {fmtPrice(balanceDue)} due 48 hours before your
                  move
                </p>
              </div>
            </div>
          </>
        ) : null}

        {premiumChrome &&
          selectedTier === "estate" &&
          !hideEstateScheduleSummary &&
          (() => {
            // See companion comment ~250 lines above. Recomputing the
            // Estate schedule from move_size + inventory_score so old
            // quotes pick up the current crew/truck minimums.
            const moveSize = String(quote.move_size ?? "").toLowerCase();
            const invScore =
              typeof (quote as unknown as { inventory_score?: number })
                .inventory_score === "number"
                ? (quote as unknown as { inventory_score: number })
                    .inventory_score
                : 0;
            const livePlan = calculateEstateDays(moveSize, invScore);
            if ((livePlan.days ?? 0) <= 1) return null;
            const ESTATE_SCHEDULE_TRUCK_LABELS: Record<string, string> = {
              sprinter: "Extended Sprinter van",
              "16ft": "16ft fully equipped truck",
              "20ft": "20ft dedicated moving truck",
              "24ft": "24ft full-size moving truck",
              "26ft": "26ft maximum-capacity truck",
            };
            // Inline floor, flooredTruckPrimary is in the parent scope.
            const inlineTruckFloor: Record<string, string> = {
              studio: "sprinter", partial: "sprinter", "1br": "sprinter",
              "2br": "16ft", "3br": "24ft", "4br": "24ft", "5br_plus": "26ft",
            };
            const inlineFloorKey =
              inlineTruckFloor[moveSize] ?? "16ft";
            const truckRank = ["sprinter", "16ft", "20ft", "24ft", "26ft"];
            const storedTruck = quote.truck_primary;
            const storedIdx = storedTruck ? truckRank.indexOf(storedTruck) : -1;
            const floorIdx = truckRank.indexOf(inlineFloorKey);
            const flooredKey =
              storedIdx === -1 || storedIdx < floorIdx
                ? inlineFloorKey
                : (storedTruck as string);
            const truckLabel =
              ESTATE_SCHEDULE_TRUCK_LABELS[flooredKey] ??
              "dedicated moving truck";
            const liveLines = buildEstateScheduleLines(
              livePlan,
              quote.move_date ?? "",
              truckLabel,
            );
            const liveHead = estateScheduleHeadline(livePlan);
            if (!liveLines.length || !liveHead.trim()) return null;
            return (
              <div
                className="mt-10 pt-8 border-t text-center max-w-xl mx-auto"
                style={{
                  borderTopColor: premiumChrome
                    ? premiumShellKind === "signature"
                      ? "rgba(74, 107, 82, 0.45)"
                      : "rgba(102, 20, 61, 0.45)"
                    : undefined,
                }}
              >
                <Calendar
                  className="w-4 h-4 shrink-0 mx-auto mb-2"
                  style={{ color: shellText!.kicker }}
                  weight="duotone"
                  aria-hidden
                />
                <div className="min-w-0 space-y-2.5">
                  <p
                    className={`${QUOTE_EYEBROW_CLASS} font-semibold`}
                    style={{ color: shellText!.muted }}
                  >
                    Schedule overview
                  </p>
                  <p
                    className="text-[13px] font-semibold leading-snug tracking-tight"
                    style={{ color: shellText!.primary }}
                  >
                    {liveHead.trim()}
                  </p>
                  <div className="space-y-2.5 text-left max-w-md mx-auto">
                    {liveLines.map((ln, i) => (
                      <p
                        key={i}
                        className={`text-[12px] leading-relaxed pl-3 border-l-2 ${
                          premiumShellKind === "signature"
                            ? "border-[#4A6B52]/55"
                            : "border-[#66143D]/50"
                        }`}
                        style={{ color: shellText!.body }}
                      >
                        {ln}
                      </p>
                    ))}
                  </div>
                  <p
                    className="text-[12px] leading-snug pt-0.5"
                    style={{ color: shellText!.secondary }}
                  >
                    Pack day is usually the day before your move unless your
                    coordinator sets a different plan.
                  </p>
                </div>
              </div>
            );
          })()}

        {INV_SERVICE_TYPES.has(quote.service_type) &&
          (quote.walkthrough_based ||
            shouldShowQuoteInventorySectionByMoveSize(quote.move_size)) && (
            <div
              className="border-t pt-5 mt-6"
              style={{
                borderColor: premiumChrome
                  ? premiumShellRuleRgba(premiumShellKind)
                  : `${FOREST}12`,
              }}
            >
              <p
                className={`${QUOTE_EYEBROW_CLASS} mb-3`}
                style={{ color: inkMuted }}
              >
                Your inventory
              </p>
              <InventoryCollapsible
                quote={quote}
                selectedAddons={selectedAddons}
                omitOuterChrome
                premiumShellKind={premiumShellKind}
              />
            </div>
          )}

        {contractAddonsList.length > 0 && (
          <div
            className="border-t pt-4"
            style={{
              borderColor: premiumChrome
                ? premiumShellRuleRgba(premiumShellKind)
                : `${FOREST}10`,
            }}
          >
            <p
              className={`${QUOTE_EYEBROW_CLASS} mb-2`}
              style={{ color: inkMuted }}
            >
              Add-ons
            </p>
            <ul className="space-y-1 text-[13px]" style={{ color: ink }}>
              {contractAddonsList.map((a, i) => (
                <li key={i}>
                  {a.name}: {fmtPrice(a.price * (a.quantity ?? 1))}
                </li>
              ))}
            </ul>
            <p
              className="text-[12px] font-semibold mt-2"
              style={{ color: ink }}
            >
              Add-ons subtotal: {fmtPrice(addonTotal)}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════
   Valuation Protection Card
   ═══════════════════════════════════════════════════ */

const VALUATION_DISPLAY: Record<string, { label: string; shortLabel: string }> =
  {
    released: {
      label: "Released Value Protection",
      shortLabel: "Released Value",
    },
    enhanced: {
      label: "Enhanced Value Protection",
      shortLabel: "Enhanced Value",
    },
    full_replacement: {
      label: "Full Replacement Value Protection",
      shortLabel: "Full Replacement",
    },
  };

const UPGRADE_TARGET: Record<string, string | null> = {
  essential: "enhanced",
  signature: "full_replacement",
  estate: null,
  // Office Priority already includes full_replacement (matches Estate),
  // so there is no upgrade target -- they're already at the ceiling.
  priority: null,
};

function ValuationProtectionCard({
  includedValuation,
  currentPackage,
  valuationTiers,
  valuationUpgrades,
  upgradeSelected,
  onToggleUpgrade,
  whiteGloveRiders = null,
  selectedRiderId = null,
  onSelectRider,
  coordinatorInsurance = null,
  declarations,
  onAddDeclaration,
  onRemoveDeclaration,
  journeyCopy = "move",
  premiumShellKind = "none",
  heading = "Your Protection",
}: {
  includedValuation: string;
  currentPackage: string;
  valuationTiers: ValuationTier[];
  valuationUpgrades: ValuationUpgrade[];
  upgradeSelected: boolean;
  onToggleUpgrade: () => void;
  /** White Glove: full-replacement rider ladder (replaces the single upgrade). */
  whiteGloveRiders?: WhiteGloveRider[] | null;
  selectedRiderId?: string | null;
  onSelectRider?: (id: string | null) => void;
  /** White Glove: coordinator-selected enhanced insurance (already in price); reflected read-only. */
  coordinatorInsurance?: {
    label: string;
    price: number;
    totalCoverage: number | null;
  } | null;
  declarations: HighValueDeclaration[];
  onAddDeclaration: (d: HighValueDeclaration) => void;
  onRemoveDeclaration: (idx: number) => void;
  /**
   * Copy variant for the section:
   *   move     — residential / office / long-distance / specialty / labour-anchor
   *   delivery — b2b_oneoff / b2b_delivery / single_item (shipment wording)
   *   service  — white_glove (delivery OR service kinds — neutral wording)
   *   event    — event logistics (weddings, galas — "per event", warmer)
   */
  journeyCopy?: "move" | "delivery" | "service" | "event";
  premiumShellKind?: PremiumShellKind;
  heading?: string;
}) {
  const wgMode = !!whiteGloveRiders && whiteGloveRiders.length > 0;
  const wgSelected = wgMode
    ? (whiteGloveRiders!.find((r) => r.id === selectedRiderId) ?? null)
    : null;
  // Coordinator pre-set the rider at quote time (price already in custom_price).
  const wgPreset = wgMode ? coordinatorInsurance : null;
  // Whichever drives the active (upgraded) protection display.
  const wgActive = wgPreset ?? wgSelected;
  const premiumChrome = premiumShellKind !== "none";
  const shellText = premiumShellInk(premiumShellKind);
  const premiumBorder = premiumShellSectionBorderClass(premiumShellKind);
  const valAccent =
    premiumShellKind === "signature" ? SIGNATURE_CTA : "#66143D";
  const valAccentSoft =
    premiumShellKind === "signature"
      ? "rgba(58, 92, 64, 0.55)"
      : "rgba(102,20,61,0.45)";
  const valAccentBorderSelected =
    premiumShellKind === "signature"
      ? "1px solid rgba(74,107,82,0.55)"
      : "1px solid rgba(102,20,61,0.5)";
  const valInputBg =
    premiumShellKind === "signature"
      ? "rgba(21,38,26,0.45)"
      : "rgba(43,4,22,0.35)";
  const [coversOpen, setCoversOpen] = useState(false);
  const [excludesOpen, setExcludesOpen] = useState(false);
  const [declFormOpen, setDeclFormOpen] = useState(false);
  const [declName, setDeclName] = useState("");
  const [declValue, setDeclValue] = useState("");

  const activeTierSlug = wgMode
    ? wgActive
      ? "full_replacement"
      : "released"
    : upgradeSelected
      ? (UPGRADE_TARGET[currentPackage] ?? includedValuation)
      : includedValuation;
  const tierData = valuationTiers.find((t) => t.tier_slug === activeTierSlug);
  /** White Glove riders override the per-item / total caps with the active rider. */
  const wgPerItem = wgActive ? 10000 : null;
  const wgTotalCoverage = wgPreset
    ? wgPreset.totalCoverage
    : (wgSelected?.totalCoverage ?? null);
  /**
   * White Glove default (no rider / no coordinator add-on): the included
   * protection is richer than residential released value, $5/lb up to $30,000,
   * $0 deductible, with full repair of any damage.
   */
  const wgDefaultIncluded = wgMode && !wgActive;
  const WG_DEFAULT_RATE_PER_LB = 5;
  const WG_DEFAULT_TOTAL_COVERAGE = 30000;
  const upgradeTarget = UPGRADE_TARGET[currentPackage];
  const upgradeData = upgradeTarget
    ? findValuationUpgrade(valuationUpgrades, currentPackage, upgradeTarget)
    : null;
  const upgradeTierData = upgradeTarget
    ? valuationTiers.find((t) => t.tier_slug === upgradeTarget)
    : null;
  const isHighest = wgMode
    ? (wgActive?.totalCoverage ?? 0) === 100000
    : currentPackage === "estate" ||
      currentPackage === "priority" ||
      (upgradeSelected && activeTierSlug === "full_replacement");

  // Premium coverage (B2B / event / white-glove) has no per-item sub-cap: a
  // client only declares a piece worth MORE than their total coverage ceiling
  // ($30k Standard, $50k / $100k riders), not the old $2,500 per-item default
  // that read nonsensically next to a $30k tier. Residential keeps its real
  // per-item caps.
  const declThreshold = wgMode
    ? wgDefaultIncluded
      ? WG_DEFAULT_TOTAL_COVERAGE
      : (wgTotalCoverage ?? tierData?.max_per_shipment ?? WG_DEFAULT_TOTAL_COVERAGE)
    : (tierData?.max_per_item ?? 2500);

  const calcFee = (val: number) => Math.max(val * 0.02, 50);

  const handleAddDeclaration = () => {
    const val = parseFloat(declValue);
    if (!declName.trim() || isNaN(val) || val <= 0) return;
    onAddDeclaration({
      item_name: declName.trim(),
      declared_value: val,
      fee: calcFee(val),
    });
    setDeclName("");
    setDeclValue("");
    setDeclFormOpen(false);
  };

  if (!tierData) return null;

  const ink = premiumChrome ? shellText!.primary : FOREST;
  const inkBody = premiumChrome ? shellText!.body : FOREST_BODY;
  const inkMuted = premiumChrome ? shellText!.muted : FOREST_MUTED;
  const rule = premiumChrome
    ? premiumShellRuleRgba(premiumShellKind)
    : `${FOREST}10`;

  const dispActive = wgDefaultIncluded
    ? { label: "Standard Protection", shortLabel: "Standard Protection" }
    : (VALUATION_DISPLAY[activeTierSlug] ?? {
        label: activeTierSlug,
        shortLabel: activeTierSlug,
      });
  const dispUpgrade = upgradeTarget
    ? (VALUATION_DISPLAY[upgradeTarget] ?? null)
    : null;

  const hasRatePerPound = tierData.rate_per_pound != null;
  /** Released valuation is always $0.60/lb (must match `damage_process` / legal copy). */
  const RELEASED_RATE_PER_LB = 0.6;
  const displayRatePerPound = wgDefaultIncluded
    ? WG_DEFAULT_RATE_PER_LB
    : activeTierSlug === "released"
      ? RELEASED_RATE_PER_LB
      : Number(tierData.rate_per_pound ?? 0);

  return (
    <section className={`mb-10 pt-6 border-t ${premiumBorder}`}>
      <h2
        className={`${premiumChrome ? "text-2xl md:text-3xl font-serif" : QUOTE_SECTION_H2_CLASS} mb-6 text-center`}
        style={{ color: premiumChrome ? shellText!.primary : WINE }}
      >
        {heading}
      </h2>

      {/* Active protection, open layout, label / value rows */}
      <div>
        <div className="flex items-start justify-between gap-4 pb-5">
          <div className="flex-1 min-w-0">
            <div
              className="text-[15px] md:text-[length:var(--text-base)] font-semibold tracking-tight"
              style={{ color: ink }}
            >
              {dispActive.shortLabel}
            </div>
            <div className="text-[11px] mt-1" style={{ color: inkMuted }}>
              {wgPreset
                ? "Included in your quote"
                : upgradeSelected
                  ? "Upgraded"
                  : journeyCopy === "delivery"
                    ? "Included with your delivery"
                    : journeyCopy === "service"
                      ? "Included with your service"
                      : journeyCopy === "event"
                        ? "Included with your event"
                        : "Included with your move"}
            </div>
          </div>
          {isHighest && (
            <span
              className={`shrink-0 ${QUOTE_EYEBROW_CLASS}`}
              style={{ color: ink }}
            >
              Highest
            </span>
          )}
        </div>

        <hr
          className="border-0 h-px w-full"
          style={{ backgroundColor: rule }}
        />

        <div className="py-5 space-y-2.5">
          {hasRatePerPound ? (
            <>
              <div className="flex justify-between items-baseline gap-6 text-[13px]">
                <span
                  className={`${QUOTE_EYEBROW_CLASS} shrink-0`}
                  style={{ color: inkMuted }}
                >
                  Coverage rate
                </span>
                <span
                  className="font-bold tabular-nums text-right"
                  style={{ color: ink }}
                >
                  {fmtPricePerLb(displayRatePerPound)}
                  <span
                    className="text-[11px] font-semibold"
                    style={{ color: inkMuted }}
                  >
                    /lb
                  </span>
                </span>
              </div>
              {wgDefaultIncluded && (
                <div className="flex justify-between items-baseline gap-6 text-[13px]">
                  <span
                    className={`${QUOTE_EYEBROW_CLASS} shrink-0`}
                    style={{ color: inkMuted }}
                  >
                    Total coverage
                  </span>
                  <span
                    className="font-bold tabular-nums text-right"
                    style={{ color: ink }}
                  >
                    up to {fmtPrice(WG_DEFAULT_TOTAL_COVERAGE)}
                  </span>
                </div>
              )}
              {(tierData.deductible === 0 || wgDefaultIncluded) && (
                <div className="flex justify-between items-baseline gap-6 text-[13px]">
                  <span
                    className={`${QUOTE_EYEBROW_CLASS} shrink-0`}
                    style={{ color: inkMuted }}
                  >
                    Deductible
                  </span>
                  <span
                    className="font-bold tabular-nums"
                    style={{ color: ink }}
                  >
                    $0
                  </span>
                </div>
              )}
              {tierData.max_per_item != null && (
                <div className="flex justify-between items-baseline gap-6 text-[13px]">
                  <span
                    className={`${QUOTE_EYEBROW_CLASS} shrink-0`}
                    style={{ color: inkMuted }}
                  >
                    Per item
                  </span>
                  <span
                    className="font-bold tabular-nums text-right"
                    style={{ color: ink }}
                  >
                    up to {fmtPrice(tierData.max_per_item)}
                  </span>
                </div>
              )}
              {tierData.max_per_shipment != null && (
                <div className="flex justify-between items-baseline gap-6 text-[13px]">
                  <span
                    className={`${QUOTE_EYEBROW_CLASS} shrink-0`}
                    style={{ color: inkMuted }}
                  >
                    {journeyCopy === "delivery"
                      ? "Per shipment"
                      : journeyCopy === "service"
                        ? "Per service"
                        : journeyCopy === "event"
                          ? "Per event"
                          : "Per move"}
                  </span>
                  <span
                    className="font-bold tabular-nums text-right"
                    style={{ color: ink }}
                  >
                    up to {fmtPrice(tierData.max_per_shipment)}
                  </span>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="flex justify-between items-baseline gap-6 text-[13px]">
                <span
                  className={`${QUOTE_EYEBROW_CLASS} shrink-0`}
                  style={{ color: inkMuted }}
                >
                  Per item
                </span>
                <span
                  className="font-bold tabular-nums text-right"
                  style={{ color: ink }}
                >
                  up to {fmtPrice(wgPerItem ?? tierData.max_per_item ?? 10000)}
                </span>
              </div>
              {!(wgMode && wgTotalCoverage == null) && (
                <div className="flex justify-between items-baseline gap-6 text-[13px]">
                  <span
                    className={`${QUOTE_EYEBROW_CLASS} shrink-0`}
                    style={{ color: inkMuted }}
                  >
                    {wgMode
                      ? "Total coverage"
                      : journeyCopy === "delivery"
                        ? "Per shipment"
                        : journeyCopy === "service"
                          ? "Per service"
                          : journeyCopy === "event"
                            ? "Per event"
                            : "Per move"}
                  </span>
                  <span
                    className="font-bold tabular-nums text-right"
                    style={{ color: ink }}
                  >
                    up to{" "}
                    {fmtPrice(
                      wgTotalCoverage ?? tierData.max_per_shipment ?? 100000,
                    )}
                  </span>
                </div>
              )}
              <div className="flex justify-between items-baseline gap-6 text-[13px]">
                <span
                  className={`${QUOTE_EYEBROW_CLASS} shrink-0`}
                  style={{ color: inkMuted }}
                >
                  Deductible
                </span>
                <span
                  className="font-bold tabular-nums text-right"
                  style={{ color: ink }}
                >
                  $0
                </span>
              </div>
            </>
          )}
        </div>

        <p
          className="text-[12px] leading-relaxed pb-5"
          style={{ color: inkBody }}
        >
          {wgDefaultIncluded
            ? "Full repair of any damaged item, or replacement at current market value where repair is not possible."
            : tierData.damage_process}
        </p>

        <hr
          className="border-0 h-px w-full"
          style={{ backgroundColor: rule }}
        />

        <div className="pt-1 space-y-0.5">
          <button
            type="button"
            onClick={() => setCoversOpen((p) => !p)}
            className="flex items-center justify-between w-full py-3 text-left"
          >
            <span className="text-[12px] font-semibold" style={{ color: ink }}>
              What&apos;s covered
            </span>
            <ChevronDown
              className={`w-4 h-4 shrink-0 transition-transform duration-200 ${coversOpen ? "rotate-180" : ""}`}
              style={{ color: ink }}
            />
          </button>
          {coversOpen && (
            <ul className="pb-3 space-y-2">
              {tierData.covers.map((c, i) => (
                <li
                  key={i}
                  className="text-[12px] leading-relaxed"
                  style={{ color: inkBody }}
                >
                  {c}
                </li>
              ))}
            </ul>
          )}

          <hr
            className="border-0 h-px w-full"
            style={{
              backgroundColor: premiumChrome
                ? premiumShellKind === "signature"
                  ? "rgba(74,107,82,0.3)"
                  : "rgba(102,20,61,0.25)"
                : `${FOREST}08`,
            }}
          />

          <button
            type="button"
            onClick={() => setExcludesOpen((p) => !p)}
            className="flex items-center justify-between w-full py-3 text-left"
          >
            <span className="text-[12px] font-semibold" style={{ color: ink }}>
              Exclusions
            </span>
            <ChevronDown
              className={`w-4 h-4 shrink-0 transition-transform duration-200 ${excludesOpen ? "rotate-180" : ""}`}
              style={{ color: ink }}
            />
          </button>
          {excludesOpen && (
            <ul className="pb-1 space-y-2">
              {tierData.excludes.map((e, i) => (
                <li
                  key={i}
                  className="text-[12px] leading-relaxed"
                  style={{ color: inkMuted }}
                >
                  {e}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {wgMode && wgPreset ? (
        <div
          className={`mt-10 pt-6 border-t ${premiumChrome ? premiumBorder : "border-[var(--brd)]/25"}`}
        >
          <p className={`${QUOTE_EYEBROW_CLASS} mb-3`} style={{ color: ink }}>
            Enhanced protection
          </p>
          <div
            className="rounded-lg border px-4 py-3.5 flex items-center justify-between gap-4"
            style={{
              borderColor: valAccent,
              backgroundColor: premiumChrome
                ? "rgba(58,92,64,0.18)"
                : `${FOREST}0D`,
            }}
          >
            <span className="min-w-0">
              <span
                className="block text-[14px] font-semibold tracking-tight"
                style={{ color: ink }}
              >
                {wgPreset.label}
              </span>
              <span
                className="block text-[11px] mt-1 leading-snug"
                style={{ color: inkMuted }}
              >
                Full replacement value · $0 deductible · included in your quote
              </span>
            </span>
            <span
              className="w-5 h-5 rounded-full flex items-center justify-center shrink-0"
              style={{ backgroundColor: valAccent }}
              aria-hidden
            >
              <Check
                className="w-3 h-3"
                weight="bold"
                style={{ color: premiumChrome ? shellText!.primary : "white" }}
              />
            </span>
          </div>
        </div>
      ) : wgMode ? (
        <div
          className={`mt-10 pt-6 border-t ${premiumChrome ? premiumBorder : "border-[var(--brd)]/25"}`}
        >
          <p className={`${QUOTE_EYEBROW_CLASS} mb-1`} style={{ color: ink }}>
            Upgrade your protection
          </p>
          <p
            className="text-[12px] leading-snug mb-4"
            style={{ color: inkBody }}
          >
            Full replacement value coverage with a $0 deductible. Choose the
            total coverage that fits.
          </p>
          <div className="space-y-3">
            {whiteGloveRiders!.map((r) => {
              const selected = selectedRiderId === r.id;
              const isEstateLevel = r.totalCoverage === 100000;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onSelectRider?.(selected ? null : r.id)}
                  aria-pressed={selected}
                  className="w-full text-left rounded-lg border px-4 py-3.5 transition-colors flex items-center justify-between gap-4"
                  style={{
                    borderColor: selected
                      ? valAccent
                      : premiumChrome
                        ? shellText!.borderSubtle
                        : `${FOREST}22`,
                    backgroundColor: selected
                      ? premiumChrome
                        ? "rgba(58,92,64,0.18)"
                        : `${FOREST}0D`
                      : "transparent",
                  }}
                >
                  <span className="min-w-0">
                    <span className="flex items-center gap-2 flex-wrap">
                      <span
                        className="text-[14px] font-semibold tracking-tight"
                        style={{ color: ink }}
                      >
                        Up to {fmtPrice(r.totalCoverage)} coverage
                      </span>
                      {isEstateLevel && (
                        <span
                          className="text-[9px] font-bold uppercase tracking-[0.1em] px-2 py-0.5 rounded-full"
                          style={{
                            color: premiumChrome ? shellText!.primary : "white",
                            backgroundColor: valAccent,
                          }}
                        >
                          Estate-level
                        </span>
                      )}
                    </span>
                    <span
                      className="block text-[11px] mt-1 leading-snug"
                      style={{ color: inkMuted }}
                    >
                      Full replacement value · {fmtPrice(r.perItem)} per item · $0
                      deductible
                    </span>
                  </span>
                  <span className="shrink-0 flex items-center gap-3">
                    <span
                      className="text-[16px] font-bold tabular-nums"
                      style={{ color: ink }}
                    >
                      {fmtPrice(r.price)}
                    </span>
                    <span
                      className="w-5 h-5 rounded-full border flex items-center justify-center shrink-0"
                      style={{
                        borderColor: selected
                          ? valAccent
                          : premiumChrome
                            ? shellText!.borderSubtle
                            : `${FOREST}40`,
                        backgroundColor: selected ? valAccent : "transparent",
                      }}
                      aria-hidden
                    >
                      {selected ? (
                        <Check
                          className="w-3 h-3"
                          weight="bold"
                          style={{
                            color: premiumChrome ? shellText!.primary : "white",
                          }}
                        />
                      ) : null}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
          <p className="text-[11px] mt-3" style={{ color: inkMuted }}>
            Optional. Your included Standard Protection applies if you do not add
            a rider.
          </p>
        </div>
      ) : upgradeData &&
        upgradeTierData &&
        dispUpgrade &&
        (!isHighest || upgradeSelected) ? (
          <div
            className={`mt-10 pt-6 border-t ${premiumChrome ? premiumBorder : "border-[var(--brd)]/25"}`}
          >
            <p className={`${QUOTE_EYEBROW_CLASS} mb-2`} style={{ color: ink }}>
              {upgradeSelected ? "Upgrade added" : "Upgrade available"}
            </p>
            <div
              className="text-[15px] font-semibold tracking-tight mb-1"
              style={{ color: ink }}
            >
              {dispUpgrade.label}
            </div>
            <p
              className="text-[12px] leading-snug mb-2"
              style={{ color: inkBody }}
            >
              {upgradeTierData.rate_description}
            </p>
            {(upgradeTierData.max_per_shipment ?? 0) > 0 && (
              <p className="text-[11px]" style={{ color: inkMuted }}>
                {/* Coverage statement must use the TARGET tier's actual limit
                    (full_replacement = $100,000 per move), not the upgrade's
                    assumed_shipment_value (a per-move-size pricing assumption,
                    e.g. $50k for a 4BR) — otherwise a Signature client sees
                    "Covers up to $50,000" while upgrading into the $100,000
                    Estate-level package. */}
                Covers up to {fmtPrice(upgradeTierData.max_per_shipment!)}{" "}
                total{" "}
                {journeyCopy === "delivery"
                  ? "shipment"
                  : journeyCopy === "service"
                    ? "service"
                    : journeyCopy === "event"
                      ? "event"
                      : "move"}{" "}
                value
              </p>
            )}

            <hr
              className="border-0 h-px w-full my-5"
              style={{ backgroundColor: rule }}
            />

            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div
                className="text-[20px] font-bold tabular-nums tracking-tight"
                style={{ color: ink }}
              >
                {fmtPrice(upgradeData.price)}
              </div>
              <button
                type="button"
                onClick={onToggleUpgrade}
                aria-label={
                  upgradeSelected
                    ? "Protection upgrade added. Click to remove upgrade."
                    : undefined
                }
                className="w-full sm:w-auto px-6 py-3 rounded-none text-[11px] font-bold uppercase tracking-[0.14em] transition-opacity hover:opacity-90 inline-flex items-center justify-center gap-2"
                style={
                  premiumChrome
                    ? {
                        backgroundColor: upgradeSelected
                          ? "transparent"
                          : valAccent,
                        color: shellText!.primary,
                        border: upgradeSelected
                          ? valAccentBorderSelected
                          : "1px solid transparent",
                      }
                    : {
                        backgroundColor: upgradeSelected
                          ? "transparent"
                          : FOREST,
                        color: upgradeSelected ? FOREST : "white",
                        border: upgradeSelected
                          ? `1px solid ${FOREST}35`
                          : "1px solid transparent",
                      }
                }
              >
                {upgradeSelected ? (
                  <>
                    <Check
                      className="w-4 h-4 shrink-0"
                      weight="bold"
                      aria-hidden
                    />
                    {journeyCopy === "delivery"
                      ? "Added to delivery"
                      : journeyCopy === "service"
                        ? "Added to protection"
                        : journeyCopy === "event"
                          ? "Added to event"
                          : "Added to move"}
                  </>
                ) : journeyCopy === "delivery" ? (
                  "Add to delivery"
                ) : journeyCopy === "service" ? (
                  "Add protection"
                ) : journeyCopy === "event" ? (
                  "Add to event"
                ) : (
                  "Add to move"
                )}
              </button>
            </div>
          </div>
        ) : null}

      <div
        className={`mt-10 pt-6 border-t ${premiumChrome ? premiumBorder : "border-[var(--brd)]/25"}`}
      >
        <div
          className="text-[12px] font-semibold tracking-tight mb-1"
          style={{ color: ink }}
        >
          High-value items
        </div>
        <p
          className="text-[11px] mb-4 leading-relaxed"
          style={{ color: inkMuted }}
        >
          Items valued over {fmtPrice(declThreshold)} can be individually
          declared for additional coverage.
        </p>

        {declarations.length > 0 && (
          <div className="mb-4">
            {declarations.map((d, i) => (
              <div
                key={i}
                className="flex items-center justify-between gap-3 py-3 border-b last:border-b-0"
                style={{ borderColor: rule }}
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div
                    className="text-[12px] font-semibold truncate"
                    style={{ color: ink }}
                  >
                    {d.item_name}
                  </div>
                  <div
                    className="text-[11px] shrink-0 tabular-nums"
                    style={{ color: inkMuted }}
                  >
                    {fmtPrice(d.declared_value)}
                  </div>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <span
                    className="text-[11px] font-semibold tabular-nums"
                    style={{ color: ink }}
                  >
                    {fmtPrice(d.fee)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onRemoveDeclaration(i)}
                    className="p-1.5 rounded-none hover:bg-black/[0.04] transition-colors"
                    aria-label={`Remove ${d.item_name}`}
                  >
                    <X className="w-3.5 h-3.5" style={{ color: inkMuted }} />
                  </button>
                </div>
              </div>
            ))}
            <div
              className="flex justify-between items-baseline pt-3 text-[11px] font-semibold"
              style={{ color: ink }}
            >
              <span
                className={`${QUOTE_EYEBROW_CLASS} tracking-[0.1em]`}
                style={{ color: inkMuted }}
              >
                Declaration fees
              </span>
              <span className="tabular-nums">
                {fmtPrice(declarations.reduce((s, d) => s + d.fee, 0))}
              </span>
            </div>
          </div>
        )}

        {!declFormOpen ? (
          <button
            type="button"
            onClick={() => setDeclFormOpen(true)}
            className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] transition-opacity hover:opacity-70"
            style={{ color: premiumChrome ? shellText!.kicker : FOREST }}
          >
            <Plus className="w-3.5 h-3.5 shrink-0" weight="bold" aria-hidden />
            Declare an item
          </button>
        ) : (
          <div className="space-y-4 pt-1">
            <div>
              <label
                className={`block ${QUOTE_EYEBROW_CLASS} mb-1.5`}
                style={{ color: inkMuted }}
              >
                Item name
              </label>
              <input
                value={declName}
                onChange={(e) => setDeclName(e.target.value)}
                placeholder="e.g. Steinway Piano"
                className="w-full px-3 py-2.5 rounded-none border text-[13px] outline-none transition-colors"
                style={{
                  borderColor: premiumChrome ? valAccentSoft : `${FOREST}18`,
                  color: ink,
                  backgroundColor: premiumChrome ? valInputBg : undefined,
                }}
                onFocus={(e) =>
                  (e.target.style.borderColor = premiumChrome
                    ? valAccent
                    : FOREST)
                }
                onBlur={(e) =>
                  (e.target.style.borderColor = premiumChrome
                    ? valAccentSoft
                    : `${FOREST}18`)
                }
              />
            </div>
            <div>
              <label
                className={`block ${QUOTE_EYEBROW_CLASS} mb-1.5`}
                style={{ color: inkMuted }}
              >
                Estimated value (CAD)
              </label>
              <input
                value={declValue}
                onChange={(e) =>
                  setDeclValue(e.target.value.replace(/[^0-9.]/g, ""))
                }
                placeholder="15,000"
                className="w-full px-3 py-2.5 rounded-none border text-[13px] outline-none transition-colors"
                style={{
                  borderColor: premiumChrome ? valAccentSoft : `${FOREST}18`,
                  color: ink,
                  backgroundColor: premiumChrome ? valInputBg : undefined,
                }}
                onFocus={(e) =>
                  (e.target.style.borderColor = premiumChrome
                    ? valAccent
                    : FOREST)
                }
                onBlur={(e) =>
                  (e.target.style.borderColor = premiumChrome
                    ? valAccentSoft
                    : `${FOREST}18`)
                }
              />
              {declValue &&
                parseFloat(declValue) > 0 &&
                parseFloat(declValue) < 50000 && (
                  <p
                    className="text-[11px] mt-1.5 font-medium"
                    style={{ color: ink }}
                  >
                    Coverage fee: {fmtPrice(calcFee(parseFloat(declValue)))}
                  </p>
                )}
              {declValue && parseFloat(declValue) >= 50000 && (
                <p
                  className="text-[11px] mt-1.5 font-medium"
                  style={{ color: premiumChrome ? shellText!.primary : WINE }}
                >
                  For items over $50,000, contact Yugo directly for custom
                  coverage.
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setDeclFormOpen(false);
                  setDeclName("");
                  setDeclValue("");
                }}
                className="px-5 py-2.5 rounded-none text-[11px] font-bold uppercase tracking-[0.12em] border transition-colors"
                style={{
                  borderColor: premiumChrome ? valAccentSoft : `${FOREST}25`,
                  color: inkBody,
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleAddDeclaration}
                disabled={
                  !declName.trim() ||
                  !declValue ||
                  parseFloat(declValue) <= 0 ||
                  parseFloat(declValue) >= 50000
                }
                className="px-6 py-2.5 rounded-none text-[11px] font-bold uppercase tracking-[0.12em] disabled:opacity-30 transition-opacity"
                style={{
                  backgroundColor: premiumChrome ? valAccent : FOREST,
                  color: premiumChrome ? shellText!.primary : "white",
                }}
              >
                Add
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function FallbackPrice({
  price,
  onConfirm,
  confirmed,
}: {
  price: number;
  onConfirm: () => void;
  confirmed: boolean;
}) {
  return (
    <section className="mb-10 pt-2">
      <div className="text-center mb-6 max-w-sm mx-auto">
        <p
          className={`${QUOTE_EYEBROW_CLASS} mb-2`}
          style={{ color: FOREST_MUTED }}
        >
          Your quote
        </p>
        <h2
          className={`${QUOTE_SECTION_H2_CLASS} mb-4`}
          style={{ color: WINE }}
        >
          {fmtPrice(price)}
        </h2>
        <p className="text-[12px] mb-6" style={{ color: FOREST_BODY }}>
          +{fmtPrice(Math.round(price * TAX_RATE))} HST
        </p>
        <button
          type="button"
          onClick={onConfirm}
          className="w-full max-w-md mx-auto py-3.5 rounded-none border-0 text-[10px] font-bold uppercase tracking-[0.12em] text-white transition-opacity hover:opacity-90"
          style={{ backgroundColor: FOREST }}
        >
          {confirmed ? "Selected" : "Continue"}
        </button>
      </div>
    </section>
  );
}

function AddOnsSection({
  addons,
  allAddons,
  includedAddons = [],
  selectedAddons,
  basePrice,
  addonTotal,
  valuationCost,
  tax,
  grandTotal,
  deposit,
  selectedTierData,
  selectedTierKey,
  toggleAddon,
  updateQty,
  updateTierIdx,
  updateVariantRow,
  addVariantRow,
  removeVariantRow,
  isProgressive,
  onContinue,
  showContinueButton = false,
  moveSize,
  premiumShellKind = "none",
  estateVoiceChrome = false,
}: {
  addons: Addon[];
  allAddons: Addon[];
  /** Coordinator-selected add-ons already baked into basePrice; shown read-only. */
  includedAddons?: {
    addon_id: string;
    slug: string;
    name: string;
    quantity: number;
    subtotal: number;
    variant?: { size: string; type: string; mount_model?: string };
  }[];
  selectedAddons: Map<string, AddonSelection>;
  basePrice: number;
  addonTotal: number;
  valuationCost: number;
  tax: number;
  grandTotal: number;
  deposit: number;
  selectedTierData: TierData | null;
  /** Currently selected tier key (essential / signature / estate). Used by
   *  Fix #7 to show every add-on expanded by default on Estate. */
  selectedTierKey?: string | null;
  moveSize?: string | null;
  toggleAddon: (addon: Addon) => void;
  updateQty: (id: string, qty: number) => void;
  updateTierIdx: (id: string, idx: number) => void;
  /** TV mount (variant_matrix): per-TV row edits. */
  updateVariantRow?: (
    addonId: string,
    index: number,
    patch: Partial<{ size: string; type: string; quantity: number }>,
  ) => void;
  addVariantRow?: (addonId: string) => void;
  removeVariantRow?: (addonId: string, index: number) => void;
  isProgressive?: boolean;
  onContinue?: () => void;
  showContinueButton?: boolean;
  premiumShellKind?: PremiumShellKind;
  /** Estate-only “Personalize” headings; Signature uses standard add-on copy on green shell */
  estateVoiceChrome?: boolean;
}) {
  const premiumChrome = premiumShellKind !== "none";
  const shellText = premiumShellInk(premiumShellKind);
  const premiumBorder = premiumShellSectionBorderClass(premiumShellKind);
  const addonListDivideClass =
    premiumShellKind === "wine"
      ? "divide-[#66143D]/30"
      : premiumShellKind === "signature"
        ? "divide-[#4A6B52]/35"
        : "";
  const addonRowOnBgClass =
    premiumShellKind === "wine"
      ? "bg-[#66143D]/10"
      : premiumShellKind === "signature"
        ? "bg-[#3A5C40]/18"
        : "";
  const toggleOnColor =
    premiumShellKind === "wine"
      ? "#66143D"
      : premiumShellKind === "signature"
        ? SIGNATURE_CTA
        : FOREST;
  // Fix #7: Estate clients see every add-on expanded, they expect to see
  // everything available, not a teaser with a "View all" reveal. Other
  // tiers keep the original collapsed default.
  const [showAll, setShowAll] = useState(
    String(selectedTierKey ?? "").toLowerCase() === "estate",
  );
  const [expandedContents, setExpandedContents] = useState<Set<string>>(
    new Set(),
  );
  const toggleContents = (id: string) =>
    setExpandedContents((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const KEY_COUNT = 3;
  const popularOrSelected = addons.filter(
    (a) => a.is_popular || selectedAddons.has(a.id),
  );
  const keyAddons =
    popularOrSelected.length > 0
      ? [
          ...popularOrSelected.filter((a) =>
            PACKING_KIT_ADDON_SLUGS.has(a.slug),
          ),
          ...popularOrSelected.filter(
            (a) => !PACKING_KIT_ADDON_SLUGS.has(a.slug),
          ),
        ].slice(0, KEY_COUNT)
      : addons.slice(0, KEY_COUNT);
  const hasMore = addons.length > keyAddons.length;
  const visibleAddons = showAll ? addons : keyAddons;

  return (
    <section className={`mb-10 pt-6 border-t ${premiumBorder}`}>
      <div
        className={`${premiumChrome ? "mb-10" : "mb-6"} mx-auto${
          estateVoiceChrome ? " pb-2" : ""
        } ${
          premiumChrome && estateVoiceChrome
            ? "max-w-3xl px-1 text-left md:text-left"
            : premiumChrome
              ? "max-w-xl px-1 text-center"
              : "max-w-xl text-center"
        }`}
      >
        {premiumChrome && estateVoiceChrome && shellText ? (
          <>
            <p
              className="text-sm uppercase tracking-[0.2em] mb-2 font-semibold"
              style={{ color: shellText.kicker }}
            >
              Personalize
            </p>
            <h2
              className="text-3xl font-serif mb-2"
              style={{ color: shellText.primary }}
            >
              Personalize Your Experience
            </h2>
            <p className="text-lg mb-8" style={{ color: shellText.secondary }}>
              {ESTATE_ADDON_SECTION_PREAMBLE.body}
            </p>
          </>
        ) : premiumChrome && shellText ? (
          <>
            <p
              className={`${QUOTE_EYEBROW_CLASS} mb-2`}
              style={{ color: shellText.kicker }}
            >
              Add-ons
            </p>
            <h2
              className={`${QUOTE_SECTION_H2_CLASS} mb-2`}
              style={{ color: shellText.primary }}
            >
              Customize your move
            </h2>
            <p
              className="text-[12px] leading-relaxed"
              style={{ color: shellText.body }}
            >
              Optional extras. Toggle only what you need.
            </p>
          </>
        ) : (
          <>
            <p
              className={`${QUOTE_EYEBROW_CLASS} mb-2`}
              style={{ color: FOREST_MUTED }}
            >
              Add-ons
            </p>
            <h2
              className={`${QUOTE_SECTION_H2_CLASS} mb-2`}
              style={{ color: WINE }}
            >
              Customize your move
            </h2>
            <p
              className="text-[12px] leading-relaxed"
              style={{ color: FOREST_BODY }}
            >
              Optional extras. Toggle only what you need.
            </p>
          </>
        )}
      </div>

      {includedAddons.length > 0 && (
        <div
          className={`mb-6 rounded-xl border px-4 py-3 ${
            premiumChrome ? premiumBorder : "border-[#2C3E2D]/15"
          } ${addonRowOnBgClass}`}
        >
          <p
            className="text-[11px] uppercase tracking-[0.18em] font-semibold mb-2"
            style={{
              color: premiumChrome && shellText ? shellText.kicker : FOREST,
            }}
          >
            Included in your quote
          </p>
          <ul className="space-y-1.5">
            {includedAddons.map((a, i) => {
              // Variant sub-line: "43-55 · Tilting · Kanto T3760"
              let variantSubline = "";
              if (a.variant) {
                // Operator directive: no mount type / brand / model on the
                // customer summary. Size is the only public-safe segment.
                variantSubline = a.variant.size.replace("-", "-") + '"';
              }
              return (
                <li
                  key={`${a.addon_id || a.slug || a.name}-${i}`}
                  className="flex items-start justify-between text-[13px]"
                >
                  <span
                    className="flex items-start gap-2"
                    style={{
                      color:
                        premiumChrome && shellText ? shellText.body : "#2C3E2D",
                    }}
                  >
                    <Check
                      className="w-3.5 h-3.5 shrink-0 mt-0.5"
                      style={{ color: toggleOnColor }}
                    />
                    <span>
                      {a.name}
                      {a.quantity > 1 && !a.variant
                        ? ` × ${a.quantity}`
                        : ""}
                      {variantSubline && (
                        <span
                          className="block text-[11px] mt-0.5"
                          style={{
                            color:
                              premiumChrome && shellText
                                ? shellText.body
                                : "#5A6B5C",
                          }}
                        >
                          {variantSubline}
                          {a.quantity > 1 ? ` · qty ${a.quantity}` : ""}
                        </span>
                      )}
                    </span>
                  </span>
                  <span
                    className="text-[12px] font-medium shrink-0"
                    style={{
                      color:
                        premiumChrome && shellText ? shellText.kicker : "#2C3E2D",
                    }}
                  >
                    Included
                  </span>
                </li>
              );
            })}
          </ul>
          {(() => {
            // If any TV mount rows present, show the inclusions bullets
            // pulled from the addon's variant_config.included list. Renders
            // once per quote block, not per row.
            const tvRow = includedAddons.find((a) => a.variant);
            if (!tvRow) return null;
            const tvAddon = allAddons.find((x) => x.id === tvRow.addon_id);
            const cfg = tvAddon?.variant_config;
            if (!cfg?.included?.length) return null;
            return (
              <div
                className="mt-3 pt-3 border-t"
                style={{
                  borderColor:
                    premiumChrome && shellText
                      ? shellText.kicker + "22"
                      : "#2C3E2D22",
                }}
              >
                <p
                  className="text-[10px] uppercase tracking-[0.15em] font-semibold mb-1.5"
                  style={{
                    color:
                      premiumChrome && shellText ? shellText.kicker : FOREST,
                  }}
                >
                  Your TV mounting includes
                </p>
                <ul className="space-y-1">
                  {cfg.included.map((it, idx) => (
                    <li
                      key={idx}
                      className="text-[11px] flex items-start gap-1.5"
                      style={{
                        color:
                          premiumChrome && shellText
                            ? shellText.body
                            : "#5A6B5C",
                      }}
                    >
                      <span aria-hidden>·</span>
                      <span>{it}</span>
                    </li>
                  ))}
                </ul>
                {cfg.not_included?.length ? (
                  <p
                    className="text-[10px] mt-2 leading-snug"
                    style={{
                      color:
                        premiumChrome && shellText
                          ? shellText.body
                          : "#5A6B5C",
                    }}
                  >
                    Not included: {cfg.not_included.join(" · ")}
                  </p>
                ) : null}
              </div>
            );
          })()}
          <p
            className="text-[11px] mt-2 leading-snug"
            style={{
              color: premiumChrome && shellText ? shellText.body : "#5A6B5C",
            }}
          >
            Already added by your coordinator and reflected in your price above.
          </p>
        </div>
      )}

      <div
        className={
          premiumChrome
            ? `divide-y ${addonListDivideClass}`
            : "divide-y divide-[#2C3E2D]/10"
        }
      >
        {visibleAddons.map((addon) => {
          const sel = selectedAddons.get(addon.id);
          const isOn = !!sel;

          let priceLabel = "";
          let computedCost = 0;
          switch (addon.price_type) {
            case "flat":
              priceLabel = fmtPrice(addon.price);
              computedCost = addon.price;
              break;
            case "per_unit":
              priceLabel = `${fmtPrice(addon.price)} ${addon.unit_label ?? "each"}`;
              computedCost = addon.price * (sel?.quantity ?? 1);
              break;
            case "tiered":
              priceLabel = "varies";
              computedCost = addon.tiers?.[sel?.tier_index ?? 0]?.price ?? 0;
              break;
            case "percent":
              computedCost = Math.round(
                basePrice * Math.min(Math.max(addon.percent_value ?? 0, 0), 1),
              );
              priceLabel = `${((addon.percent_value ?? 0) * 100).toFixed(0)}% (${fmtPrice(computedCost)})`;
              break;
          }

          const packingKitContentsIdx =
            PACKING_KIT_ADDON_SLUGS.has(addon.slug) &&
            isOn &&
            addon.price_type === "tiered" &&
            addon.tiers?.length
              ? Math.min(
                  Math.max(0, sel?.tier_index ?? 0),
                  addon.tiers.length - 1,
                )
              : moveSize
                ? (PACKING_KIT_TIER_IDX[moveSize] ?? 0)
                : 0;

          return (
            <div
              key={addon.id}
              className={`py-3 transition-colors ${
                premiumChrome
                  ? `first:pt-0 px-4 ${isOn ? addonRowOnBgClass : ""}`
                  : `first:pt-0 ${isOn ? "bg-[#FFFCF6]/80" : ""}`
              }`}
            >
              <div className="flex flex-col gap-1.5 min-[420px]:flex-row min-[420px]:items-start min-[420px]:gap-3">
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isOn}
                    onClick={() => toggleAddon(addon)}
                    data-no-min-height
                    className="relative w-11 h-6 rounded-full transition-colors shrink-0 mt-0.5 flex-shrink-0"
                    style={{
                      backgroundColor: isOn
                        ? premiumChrome
                          ? toggleOnColor
                          : FOREST
                        : "#D5D0C8",
                    }}
                  >
                    <span
                      className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                        isOn ? "translate-x-5" : "translate-x-0"
                      }`}
                    />
                  </button>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className="text-[13px] font-semibold"
                        style={{
                          color: isOn
                            ? premiumChrome
                              ? shellText!.primary
                              : WINE
                            : premiumChrome
                              ? shellText!.primary
                              : FOREST,
                        }}
                      >
                        {premiumChrome
                          ? estateAddonDisplayName(addon.slug, addon.name)
                          : addon.name}
                      </span>
                      {PACKING_KIT_ADDON_SLUGS.has(addon.slug) && (
                        <span
                          className="font-medium uppercase tracking-[0.12em] text-[7px] sm:text-[8px] inline-flex items-center shrink-0 whitespace-nowrap"
                          style={{
                            color: premiumChrome ? "#C8F0D8" : "#492A1D",
                          }}
                        >
                          · Free delivery
                        </span>
                      )}
                    </div>
                    {addon.description && (
                      <p
                        className="text-[11px] mt-0.5 leading-snug"
                        style={{
                          color: premiumChrome ? shellText!.body : FOREST_BODY,
                        }}
                      >
                        {addon.description}
                      </p>
                    )}

                    {/* Packing kit contents expand, tier dropdown drives copy when kit is on */}
                    {PACKING_KIT_ADDON_SLUGS.has(addon.slug) &&
                      (moveSize ||
                        (isOn &&
                          addon.price_type === "tiered" &&
                          !!addon.tiers?.length)) && (
                        <div className="mt-1.5">
                          <button
                            type="button"
                            data-no-min-height
                            onClick={() => toggleContents(addon.id)}
                            className={`${QUOTE_EYEBROW_CLASS} transition-opacity hover:opacity-70 inline-flex items-center gap-1.5`}
                            style={{
                              color: premiumChrome ? shellText!.kicker : FOREST,
                            }}
                          >
                            {expandedContents.has(addon.id) ? (
                              <>
                                Hide contents{" "}
                                <ChevronUp
                                  className="w-3 h-3 shrink-0"
                                  aria-hidden
                                />
                              </>
                            ) : (
                              <>
                                What&apos;s included{" "}
                                <ChevronDown
                                  className="w-3 h-3 shrink-0"
                                  aria-hidden
                                />
                              </>
                            )}
                          </button>
                          {expandedContents.has(addon.id) && (
                            <p
                              className="mt-2 text-[11px] leading-relaxed px-3 py-2.5 rounded-none border break-words"
                              style={
                                premiumChrome
                                  ? premiumShellKind === "signature"
                                    ? {
                                        color: shellText!.body,
                                        backgroundColor:
                                          "rgba(21, 38, 26, 0.55)",
                                        borderColor: "rgba(74, 107, 82, 0.5)",
                                      }
                                    : {
                                        color: shellText!.body,
                                        backgroundColor:
                                          "rgba(43, 4, 22, 0.45)",
                                        borderColor: "rgba(102, 20, 61, 0.45)",
                                      }
                                  : {
                                      color: FOREST_BODY,
                                      backgroundColor: "#FAFAF8",
                                      borderColor: `${FOREST}15`,
                                    }
                              }
                            >
                              {packingKitContentsByIndex(packingKitContentsIdx)}
                            </p>
                          )}
                        </div>
                      )}

                    {isOn && addon.price_type === "per_unit" && (
                      <span className="mt-2 inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            updateQty(addon.id, (sel?.quantity ?? 1) - 1)
                          }
                          className="min-h-7 min-w-7 rounded-none border-0 bg-transparent p-0 text-[15px] font-bold leading-none flex items-center justify-center transition-opacity hover:opacity-70"
                          style={{
                            color: premiumChrome ? shellText!.primary : FOREST,
                          }}
                          aria-label="Decrease quantity"
                        >
                          &minus;
                        </button>
                        <span
                          className="text-[13px] font-semibold w-6 text-center tabular-nums leading-none"
                          style={{
                            color: premiumChrome ? shellText!.primary : FOREST,
                          }}
                        >
                          {sel?.quantity ?? 1}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateQty(addon.id, (sel?.quantity ?? 1) + 1)
                          }
                          className="min-h-7 min-w-7 rounded-none border-0 bg-transparent p-0 text-[15px] font-bold leading-none flex items-center justify-center transition-opacity hover:opacity-70"
                          style={{
                            color: premiumChrome ? shellText!.primary : FOREST,
                          }}
                          aria-label="Increase quantity"
                        >
                          +
                        </button>
                        <span
                          className="text-[11px] ml-0.5 leading-none"
                          style={{
                            color: premiumChrome
                              ? shellText!.secondary
                              : FOREST_BODY,
                          }}
                        >
                          {addon.unit_label ?? "units"}
                        </span>
                      </span>
                    )}

                    {isOn && addon.price_type === "tiered" && addon.tiers && (
                      <div className="mt-2 w-full min-w-0 max-w-full">
                        <select
                          value={sel?.tier_index ?? 0}
                          onChange={(e) =>
                            updateTierIdx(addon.id, parseInt(e.target.value))
                          }
                          className="text-[12px] rounded-none border px-3 py-2.5 w-full min-w-0 min-[420px]:w-auto min-[420px]:min-w-[12rem] min-[420px]:max-w-md"
                          style={
                            premiumChrome
                              ? premiumShellKind === "signature"
                                ? {
                                    borderColor: "rgba(244,250,245,0.35)",
                                    color: shellText!.primary,
                                    backgroundColor: "rgba(21, 38, 26, 0.6)",
                                  }
                                : {
                                    borderColor: "rgba(249,237,228,0.35)",
                                    color: shellText!.primary,
                                    backgroundColor: "rgba(43, 4, 22, 0.5)",
                                  }
                              : {
                                  borderColor: "#D5D0C8",
                                  color: FOREST,
                                  backgroundColor: "#FFFFFF",
                                }
                          }
                        >
                          {addon.tiers.map((t, i) => (
                            <option key={i} value={i}>
                              {t.label} - {fmtPrice(t.price)}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    {isOn &&
                      addon.price_type === "variant_matrix" &&
                      updateVariantRow &&
                      addVariantRow &&
                      removeVariantRow && (
                        <TVMountClientPicker
                          config={addon.variant_config ?? null}
                          variants={sel?.variants ?? []}
                          onUpdate={(i, patch) =>
                            updateVariantRow(addon.id, i, patch)
                          }
                          onAdd={() => addVariantRow(addon.id)}
                          onRemove={(i) => removeVariantRow(addon.id, i)}
                          premiumChrome={premiumChrome}
                          shellText={shellText}
                          premiumShellKind={premiumShellKind}
                        />
                      )}
                  </div>
                </div>

                <div className="text-left min-[420px]:text-right shrink-0 min-[420px]:pt-0 w-full min-[420px]:w-auto pl-14 min-[420px]:pl-0">
                  <span
                    className="text-[13px] font-bold tabular-nums leading-none"
                    style={{
                      fontFamily: "var(--font-body)",
                      color: isOn
                        ? premiumChrome
                          ? shellText!.primary
                          : WINE
                        : premiumChrome
                          ? shellText!.muted
                          : FOREST_MUTED,
                    }}
                  >
                    {isOn ? fmtPrice(computedCost) : priceLabel}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {hasMore && (
        <button
          type="button"
          onClick={() => setShowAll((p) => !p)}
          className={`w-full mt-4 py-3 ${QUOTE_EYEBROW_CLASS} transition-opacity rounded-none hover:opacity-70 border-t ${
            premiumChrome
              ? premiumShellKind === "signature"
                ? "border-[#4A6B52]/28"
                : "border-[#66143D]/25"
              : "border-[#2C3E2D]/10"
          }`}
          style={{ color: premiumChrome ? shellText!.kicker : FOREST }}
        >
          {showAll ? "Show less" : `View all ${addons.length} add-ons`}
          <ChevronDown
            size={12}
            className="inline ml-1.5 transition-transform text-current"
            style={{ transform: showAll ? "rotate(180deg)" : "rotate(0deg)" }}
            aria-hidden
          />
        </button>
      )}

      {/* Running total bar */}
      {(addonTotal > 0 || valuationCost > 0) &&
        (selectedTierData || basePrice > 0) && (
          <div
            className={`mt-6 pt-5 border-t ${premiumChrome ? premiumBorder : "border-[var(--brd)]/30"}`}
          >
            <p
              className={`${QUOTE_EYEBROW_CLASS} mb-3`}
              style={{
                color: premiumChrome ? shellText!.kicker : FOREST_MUTED,
              }}
            >
              Summary
            </p>
            <div className="space-y-2 mb-3">
              <div
                className="flex items-baseline justify-between gap-4 text-[12px]"
                style={{
                  color: premiumChrome ? shellText!.primary : FOREST,
                }}
              >
                <span>Base price</span>
                <span className="font-bold tabular-nums">
                  {fmtPrice(basePrice)}
                </span>
              </div>
              {addonTotal > 0 && (
                <div
                  className="flex items-baseline justify-between gap-4 text-[12px]"
                  style={{
                    color: premiumChrome ? shellText!.primary : FOREST,
                  }}
                >
                  <span>Add-ons</span>
                  <span
                    className="font-bold tabular-nums"
                    style={{
                      color: premiumChrome ? shellText!.primary : FOREST,
                    }}
                  >
                    {fmtPrice(addonTotal)}
                  </span>
                </div>
              )}
              {valuationCost > 0 && (
                <div
                  className="flex items-baseline justify-between gap-4 text-[12px]"
                  style={{
                    color: premiumChrome ? shellText!.primary : FOREST,
                  }}
                >
                  <span>Protection upgrade</span>
                  <span
                    className="font-bold tabular-nums"
                    style={{
                      color: premiumChrome ? shellText!.primary : WINE,
                    }}
                  >
                    {fmtPrice(valuationCost)}
                  </span>
                </div>
              )}
              <div
                className="flex items-baseline justify-between gap-4 text-[12px]"
                style={{
                  color: premiumChrome ? shellText!.body : FOREST_BODY,
                }}
              >
                <span>HST (13%)</span>
                <span className="tabular-nums">{fmtPrice(tax)}</span>
              </div>
              <hr
                className="border-0 h-px w-full my-2"
                style={{
                  backgroundColor: premiumChrome
                    ? premiumShellRuleRgba(premiumShellKind)
                    : `${FOREST}10`,
                }}
              />
              <div
                className="flex items-baseline justify-between gap-4 text-[13px] font-bold"
                style={{ color: premiumChrome ? shellText!.primary : WINE }}
              >
                <span>Total</span>
                <span
                  className="tabular-nums text-[15px] leading-none"
                  style={{ fontFamily: "var(--font-body)" }}
                >
                  {fmtPrice(grandTotal)}
                </span>
              </div>
            </div>
            <p
              className="text-[11px] leading-snug"
              style={{
                color: premiumChrome ? shellText!.secondary : FOREST_BODY,
              }}
            >
              <span
                className="font-semibold"
                style={{
                  color: premiumChrome ? shellText!.primary : FOREST,
                }}
              >
                {fmtPrice(deposit)}
              </span>
              {premiumChrome
                ? " deposit to reserve · Balance due 48 hours before your move"
                : " deposit to confirm · Balance due 48 hours before your move"}
            </p>
          </div>
        )}

      {showContinueButton && onContinue && (
        <div className="mt-6 pb-10 flex flex-col items-center gap-3">
          <button
            type="button"
            onClick={onContinue}
            className={
              premiumChrome
                ? premiumShellKind === "wine"
                  ? estateCtaButtonClassCompact
                  : signatureCtaButtonClassCompact
                : "w-full max-w-md py-3.5 rounded-none border-0 text-[10px] font-bold uppercase tracking-[0.12em] text-white transition-opacity hover:opacity-90"
            }
            style={premiumChrome ? undefined : { backgroundColor: FOREST }}
          >
            Continue
          </button>
          <button
            type="button"
            onClick={onContinue}
            className="text-[12px] font-medium transition-opacity hover:opacity-70"
            style={{ color: premiumChrome ? shellText!.kicker : "#4F4B47" }}
          >
            Skip, no add-ons needed
          </button>
        </div>
      )}
    </section>
  );
}
