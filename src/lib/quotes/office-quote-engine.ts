/**
 * Office quote engine — turns the inventory-driven labour estimate into three
 * priced tiers (Essential / Signature / Priority). The commercial parallel to
 * calcResidential(), but the tiers diverge by SCOPE (who packs / unpacks / PM),
 * with every dollar derived from real inventory labour, not a flat multiplier.
 *
 * Price per tier =
 *     move labour   (handling + transport man-hours × MOVE_RATE)   — all tiers
 *   + pack labour   (IT or full pack + unpack man-hours × PACK_RATE)
 *   + trucks        (trucks × days × TRUCK_DAY_RATE)
 *   + supplies      (IT supplies on Signature, full supplies on Priority)
 *   + on-site PM    (Priority only: days × PM_DAY_RATE)
 *   + surcharges    (after-hours ×, weekend +, distance, access)
 *   then min floor + $50 rounding.
 *
 * CALIBRATION v1: the rate set below lands the Ataccama inventory on the price
 * anchors at base conditions: Essential $5,500 / Signature $6,500 / Priority
 * $8,000. All rates are overridable via the config arg (wired to platform_config
 * when this is connected to the live generate route).
 *
 * CONFIDENCE BAND: a sanity check, not a hard rule. Because office moves are
 * often PARTIAL (only selected items leave a large floor), $/sqft runs naturally
 * low and cannot be a lower bound for those jobs. So the band is asymmetric:
 *   - upper bound always applies (price too high for the footprint → review)
 *   - lower bound applies ONLY to full (non-partial) moves with a moving_sqft
 * The inventory remains the primary driver; the band only flags outliers for an
 * admin to custom-quote.
 */

import {
  OFFICE_TIER_DEFINITIONS,
  OFFICE_TIER_ORDER,
  type OfficeTierKey,
} from "@/lib/tiers/office-tier-definitions";
import type { OfficeLabourEstimate } from "@/lib/quotes/office-inventory-labour";
import {
  deriveOfficeAccessModel,
  type OfficeSiteAccess,
} from "@/lib/quotes/office-access-model";

export interface OfficeQuoteContext {
  /** One-way drive distance (km). Beyond the free threshold bills per km. */
  distanceKm?: number;
  /** Evening / overnight access → labour multiplier. */
  afterHours?: boolean;
  /** Weekend access → flat surcharge. */
  weekend?: boolean;
  /**
   * Explicit total access surcharge for origin + destination. When set it wins;
   * otherwise it is derived from originAccess/destAccess against the inventory
   * volume (the office access model, tier-agnostic).
   */
  accessSurcharge?: number;
  /** Per-building commercial access (origin). Drives the derived surcharge. */
  originAccess?: OfficeSiteAccess | null;
  /** Per-building commercial access (destination). */
  destAccess?: OfficeSiteAccess | null;
  /** Estimated square footage ACTUALLY moving (preferred for the band). */
  movingSqft?: number | null;
  /** Full origin footprint — used only as an upper sanity bound. */
  totalOriginSqft?: number | null;
  /** Selected-items / partial move → suppresses the $/sqft lower bound. */
  partialMove?: boolean;
  /**
   * Operator crew override. Office pricing is man-hours based (crew count is NOT
   * a pricing input), so this changes only the displayed crew — every tier shows
   * this exact number, bypassing the volume-derived crew and per-tier minimums.
   */
  crewOverride?: number;
}

export interface OfficeQuoteConfig {
  moveRate?: number;
  packRate?: number;
  truckDayRate?: number;
  itSuppliesPerItem?: number;
  fullSuppliesPerUnit?: number;
  pmDayRate?: number;
  afterHoursMultiplier?: number;
  weekendSurcharge?: number;
  freeDistanceKm?: number;
  perKm?: number;
  taxRate?: number;
  depositPct?: number;
  minPrice?: number;
  rounding?: number;
  sqftBandLow?: number;
  sqftBandHigh?: number;
}

const DEFAULTS: Required<OfficeQuoteConfig> = {
  moveRate: 53.4,
  packRate: 36,
  truckDayRate: 350,
  itSuppliesPerItem: 21.5,
  fullSuppliesPerUnit: 2.0,
  pmDayRate: 300,
  afterHoursMultiplier: 1.2,
  weekendSurcharge: 200,
  freeDistanceKm: 40,
  perKm: 4,
  taxRate: 0.13,
  depositPct: 30,
  minPrice: 1500,
  rounding: 50,
  sqftBandLow: 4,
  sqftBandHigh: 10,
};

export interface OfficeTierBreakdown {
  moveLabour: number;
  packLabour: number;
  trucks: number;
  supplies: number;
  onsitePM: number;
  afterHoursAdj: number;
  weekendSurcharge: number;
  distanceSurcharge: number;
  accessSurcharge: number;
}

export interface OfficeTierPrice {
  key: OfficeTierKey;
  /** Pre-tax tier price (rounded). */
  price: number;
  deposit: number;
  tax: number;
  total: number;
  crew: number;
  trucks: number;
  days: number;
  breakdown: OfficeTierBreakdown;
}

export interface OfficeConfidence {
  level: "high" | "review";
  reason: string;
  pricePerSqft: number | null;
  bandLow: number;
  bandHigh: number;
}

export interface OfficeQuoteResult {
  tiers: Record<OfficeTierKey, OfficeTierPrice>;
  confidence: OfficeConfidence;
  factors: Record<string, unknown>;
}

const round = (n: number, step: number) => Math.round(n / step) * step;
const r2 = (n: number) => Math.round(n * 100) / 100;

export function calcOfficeTiers(
  labour: OfficeLabourEstimate,
  ctx: OfficeQuoteContext = {},
  config: OfficeQuoteConfig = {},
): OfficeQuoteResult {
  const c = { ...DEFAULTS, ...config };

  const moveLabourManHours = labour.handlingManHours + labour.transportManHours;
  const distanceSurcharge =
    Math.max(0, (ctx.distanceKm ?? 0) - c.freeDistanceKm) * c.perKm;
  const weekendSurcharge = ctx.weekend ? c.weekendSurcharge : 0;

  // ── Commercial access model (origin + destination) ──
  // Tier-agnostic: the same physical access work is added equally to every
  // tier. An explicit ctx.accessSurcharge (legacy / override) still wins.
  const accessModel = deriveOfficeAccessModel(
    ctx.originAccess ?? null,
    ctx.destAccess ?? null,
    labour.unitCount,
    { moveRate: c.moveRate },
  );
  const accessSurcharge = ctx.accessSurcharge ?? accessModel.surcharge;
  // A building rule can force after-hours even when the operator didn't tick it.
  const effectiveAfterHours = !!ctx.afterHours || accessModel.afterHoursRequired;
  // High access complexity staffs one more crew (staffing only — office bills
  // man-hours, not crew-hours, so this never changes the price).
  const accessExtraCrew = accessModel.recommendExtraCrew ? 1 : 0;

  const tiers = {} as Record<OfficeTierKey, OfficeTierPrice>;

  // First pass: compute the unfloored pre-tax price + per-tier
  // metadata for every tier. We need ALL three pricePre values before
  // we can decide whether to apply the minimum-price floor uplift,
  // otherwise per-tier Math.max(minPrice, ...) collapses the ladder
  // (all three tiers landing below minPrice clamp to identical prices
  // -- operator caught this on YG-30346 where a near-empty inventory
  // produced \$1,550 / \$1,550 / \$1,550 with the right rail looking
  // like the override editor had wiped tier differentiation).
  type Interim = {
    tier: OfficeTierKey;
    pricePre: number;
    crew: number;
    trucks: number;
    days: number;
    breakdown: OfficeTierBreakdown;
  };
  const interim: Interim[] = [];

  for (const tier of OFFICE_TIER_ORDER) {
    const def = OFFICE_TIER_DEFINITIONS[tier];
    const lt = labour.perTier[tier];
    // Crew override is the base (Essential) crew; higher tiers keep their
    // relative increment so Priority still reads as a bigger crew than the
    // lighter tiers (e.g. override 2 -> Essential 2 / Signature 3 / Priority 4).
    // Office pricing is man-hours based, so crew is display-only here.
    const essentialMin = OFFICE_TIER_DEFINITIONS[OFFICE_TIER_ORDER[0]].ops.crewMinimum;
    const tierCrewDelta = Math.max(0, def.ops.crewMinimum - essentialMin);
    const crew =
      ctx.crewOverride && ctx.crewOverride > 0
        ? Math.max(1, ctx.crewOverride + tierCrewDelta) + accessExtraCrew
        : Math.max(labour.crew, def.ops.crewMinimum) + accessExtraCrew;
    const trucks = labour.trucks;
    const days = lt.days;

    // Pack labour man-hours by scope.
    const packManHours =
      tier === "essential"
        ? 0
        : tier === "signature"
          ? labour.itPackManHours
          : labour.fullPackManHours + labour.fullUnpackManHours;

    // Labour (move + pack), with after-hours premium applied to labour only.
    const labourBase =
      moveLabourManHours * c.moveRate + packManHours * c.packRate;
    const afterHoursAdj = effectiveAfterHours
      ? labourBase * (c.afterHoursMultiplier - 1)
      : 0;

    const moveLabour = r2(moveLabourManHours * c.moveRate);
    const packLabour = r2(packManHours * c.packRate);
    const trucksCost = trucks * days * c.truckDayRate;

    const supplies =
      tier === "essential"
        ? 0
        : tier === "signature"
          ? r2(labour.itItemCount * c.itSuppliesPerItem)
          : r2(labour.unitCount * c.fullSuppliesPerUnit);

    const onsitePM = def.ops.onsitePM ? days * c.pmDayRate : 0;

    const pricePre =
      labourBase +
      afterHoursAdj +
      trucksCost +
      supplies +
      onsitePM +
      weekendSurcharge +
      distanceSurcharge +
      accessSurcharge;

    interim.push({
      tier,
      pricePre,
      crew,
      trucks,
      days,
      breakdown: {
        moveLabour,
        packLabour,
        trucks: trucksCost,
        supplies,
        onsitePM,
        afterHoursAdj: r2(afterHoursAdj),
        weekendSurcharge,
        distanceSurcharge: r2(distanceSurcharge),
        accessSurcharge,
      },
    });
  }

  // Minimum-price floor lift. If Essential (the cheapest tier) lands below the
  // floor, lift EVERY tier by the same fixed deficit (floor - essentialPre)
  // rather than scaling. The old code multiplied all tiers by floor/essentialPre,
  // which gave the SMALLEST jobs the biggest multiplier on their upper tiers —
  // so a 5-desk Priority ($2,450) could cost more than a 50-desk Priority
  // ($2,100). An additive lift keeps the dollar spread between tiers intact and
  // is monotonic: a smaller job can never price above a larger one.
  const essentialPre = interim[0]?.pricePre ?? 0;
  const floor = c.minPrice;
  const floorLift =
    essentialPre > 0 && essentialPre < floor ? floor - essentialPre : 0;

  for (const r of interim) {
    const lifted = r.pricePre + floorLift;
    // Still respect minPrice as the absolute floor for every tier (covers the
    // essentialPre === 0 empty-inventory case where floorLift stays 0).
    const price = Math.max(floor, round(lifted, c.rounding));
    const tax = Math.round(price * c.taxRate);
    const total = price + tax;
    const deposit = Math.round(price * (c.depositPct / 100));

    tiers[r.tier] = {
      key: r.tier,
      price,
      deposit,
      tax,
      total,
      crew: r.crew,
      trucks: r.trucks,
      days: r.days,
      breakdown: r.breakdown,
    };
  }

  // ── Confidence band (asymmetric, partial-move aware) ──
  const footprint = ctx.movingSqft ?? ctx.totalOriginSqft ?? null;
  const refPrice = tiers.priority.price; // full-service tier vs the footprint
  let confidence: OfficeConfidence;
  if (!footprint || footprint <= 0) {
    confidence = {
      level: "high",
      reason: "No square footage provided to cross-check against.",
      pricePerSqft: null,
      bandLow: c.sqftBandLow,
      bandHigh: c.sqftBandHigh,
    };
  } else {
    const pricePerSqft = r2(refPrice / footprint);
    if (pricePerSqft > c.sqftBandHigh) {
      confidence = {
        level: "review",
        reason: `Priority is $${pricePerSqft}/sqft, above the $${c.sqftBandHigh}/sqft benchmark, confirm the inventory and footprint.`,
        pricePerSqft,
        bandLow: c.sqftBandLow,
        bandHigh: c.sqftBandHigh,
      };
    } else if (
      !ctx.partialMove &&
      ctx.movingSqft &&
      pricePerSqft < c.sqftBandLow
    ) {
      confidence = {
        level: "review",
        reason: `Priority is $${pricePerSqft}/sqft, below the $${c.sqftBandLow}/sqft benchmark for a full move, the inventory may be light.`,
        pricePerSqft,
        bandLow: c.sqftBandLow,
        bandHigh: c.sqftBandHigh,
      };
    } else {
      confidence = {
        level: "high",
        reason: ctx.partialMove
          ? `Partial move, $${pricePerSqft}/sqft is expected to run below the full-move benchmark.`
          : `$${pricePerSqft}/sqft is within the expected band.`,
        pricePerSqft,
        bandLow: c.sqftBandLow,
        bandHigh: c.sqftBandHigh,
      };
    }
  }

  const factors = {
    office_pricing_model: "inventory_scope_tiered",
    office_labour_calibration_version: labour.calibrationVersion,
    office_volume_score: labour.volumeScore,
    office_crew:
      ctx.crewOverride && ctx.crewOverride > 0 ? ctx.crewOverride : labour.crew,
    office_trucks: labour.trucks,
    /** Truck size ("16ft" small offices, "20ft" medium/large). Consumed
     *  by the generate route to stamp moves.truck_primary so the fleet
     *  display scales with volume instead of defaulting to 16ft. */
    office_truck_size: labour.truckSize,
    office_unit_count: labour.unitCount,
    office_it_item_count: labour.itItemCount,
    office_move_labour_manhours: r2(moveLabourManHours),
    office_handling_manhours: labour.handlingManHours,
    office_transport_manhours: labour.transportManHours,
    office_it_pack_manhours: labour.itPackManHours,
    office_full_pack_manhours: labour.fullPackManHours,
    office_full_unpack_manhours: labour.fullUnpackManHours,
    office_per_tier_days: {
      essential: labour.perTier.essential.days,
      signature: labour.perTier.signature.days,
      priority: labour.perTier.priority.days,
    },
    office_after_hours: effectiveAfterHours,
    office_after_hours_building_rule: accessModel.afterHoursRequired,
    office_weekend: !!ctx.weekend,
    // Commercial access model — surcharge + ops flags surfaced for display and
    // move tasks. Raw per-site inputs are stashed so a re-quote / edit restores
    // the fields. accessSurcharge (below in breakdown) lifts every tier equally.
    office_access: accessModel.present
      ? {
          surcharge: accessSurcharge,
          per_cycle_minutes: accessModel.perCycleMinutes,
          loading_cycles: accessModel.loadingCycles,
          access_crew_minutes: accessModel.accessCrewMinutes,
          complexity: accessModel.complexityRating,
          recommend_extra_crew: accessModel.recommendExtraCrew,
          after_hours_required: accessModel.afterHoursRequired,
          scheduling_flags: accessModel.schedulingFlags,
          drivers: accessModel.drivers,
          origin_input: ctx.originAccess ?? null,
          dest_input: ctx.destAccess ?? null,
        }
      : null,
    office_distance_km: ctx.distanceKm ?? null,
    office_partial_move: !!ctx.partialMove,
    office_moving_sqft: ctx.movingSqft ?? null,
    office_total_origin_sqft: ctx.totalOriginSqft ?? null,
    office_confidence: confidence.level,
    office_rates: {
      move_rate: c.moveRate,
      pack_rate: c.packRate,
      truck_day_rate: c.truckDayRate,
      it_supplies_per_item: c.itSuppliesPerItem,
      full_supplies_per_unit: c.fullSuppliesPerUnit,
      pm_day_rate: c.pmDayRate,
    },
  };

  return { tiers, confidence, factors };
}
