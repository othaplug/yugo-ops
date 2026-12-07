/**
 * HubSpot deal name builder.
 *
 * Format (using | separator):
 *   Residential: First Last | Tier | Size | City
 *   B2B:         [B2B] | Company | Vertical | City
 *   PM:          [PM] | Tenant | City
 *
 * Result is capped at 200 characters (HubSpot limit).
 */

import { SERVICE_TYPE_LABELS, MOVE_SIZE_LABELS, TIER_LABELS } from "@/lib/displayLabels"

/** Service type slugs that indicate a B2B (commercial) context. */
const B2B_SERVICE_TYPE_SET = new Set([
  "office_move",
  "office",
  "b2b_delivery",
  "b2b_oneoff",
  "b2b_one_off",
  "b2b_one_off_delivery",
  "b2b_day_rate_delivery",
  "commercial_delivery",
  "single_item",
  "labour_only",
])

export type ServiceCategory = "b2b" | "pm" | "residential"

/**
 * Classify a service type (and optional PM flag) into a broad deal category.
 * B2B types: office moves, all b2b_* slugs, single_item, labour_only.
 * PM: moves flagged with is_pm_move.
 * Residential: local_move, long_distance, white_glove, specialty, event, bin_rental.
 */
export function serviceCategory(
  serviceType: string | null | undefined,
  isPmMove?: boolean | null,
): ServiceCategory {
  if (isPmMove) return "pm"
  const st = String(serviceType || "")
    .trim()
    .toLowerCase()
  if (B2B_SERVICE_TYPE_SET.has(st) || st.startsWith("b2b_")) return "b2b"
  return "residential"
}

/**
 * Infer a deal's broad category from its HubSpot deal NAME, for legacy / hand-made
 * deals that have no `service_type` property stored. Deal names follow a fixed
 * convention (see the file header): B2B deals are prefixed "[B2B]", PM deals
 * "[PM]", and residential deals have no prefix (they lead with the client name).
 * Used by the duplicate guard so an unrelated "[B2B]" deal no longer blocks a
 * residential/specialty quote's send-time deal creation.
 */
export function inferDealCategoryFromName(
  dealName: string | null | undefined,
): ServiceCategory {
  const n = String(dealName || "").trim().toLowerCase()
  if (n.startsWith("[b2b]")) return "b2b"
  if (n.startsWith("[pm]")) return "pm"
  return "residential"
}

/** Extract the city segment from a full address string. */
function extractCity(address: string | null | undefined): string {
  if (!address) return ""
  const s = String(address).trim()
  // Typical format: "123 Street, City, Province ZIP" or "123 Street, City, State 12345"
  const parts = s.split(",").map((p) => p.trim()).filter(Boolean)
  if (parts.length >= 2) {
    // Second-to-last segment is generally city; last is state/province + zip
    const candidate = parts[parts.length - 2]
    // Strip trailing two-letter province/state code if present in this segment
    return candidate.replace(/\s+[A-Z]{2}\s*$/, "").trim()
  }
  return ""
}

/** Format a move-size slug for display in the HubSpot deal name.
 *  Uses {@link MOVE_SIZE_LABELS} for canonical slugs so "1br" → "1 Bedroom",
 *  "4br_plus" → "4+ Bedrooms", "office_large" → "Large Office". Falls back
 *  to title-cased underscore-replacement for unknown slugs. The previous
 *  implementation used /\b\w/g which left "1br" untouched (single word) —
 *  hence the lowercase "1br" leaking into deal names. */
function formatSize(size: string | null | undefined): string {
  const s = String(size || "").trim()
  if (!s) return ""
  const key = s.toLowerCase()
  if (MOVE_SIZE_LABELS[key]) return MOVE_SIZE_LABELS[key]
  return s
    .replace(/_/g, " ")
    .replace(/\b(\d+)\s*bed(room)?s?\b/i, "$1 Bed")
    .replace(/\bstudio\b/i, "Studio")
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

/** Format a tier slug for display in the HubSpot deal name.
 *  "essential" → "Essential", "curated" → "Essential", "signature" →
 *  "Signature", "estate" → "Estate". Falls back to title-cased input. */
function formatTier(tier: string | null | undefined): string {
  const s = String(tier || "").trim()
  if (!s) return ""
  const key = s.toLowerCase()
  if (TIER_LABELS[key]) return TIER_LABELS[key]
  return s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
}

/** Build a structured HubSpot deal name. */
export function buildHubSpotDealName(opts: {
  serviceType?: string | null
  isPmMove?: boolean | null
  firstName?: string | null
  lastName?: string | null
  /** Company / organisation name — used as the primary subject for B2B deals. */
  businessName?: string | null
  /** Residential tier label (signature / curated / essential). Only shown for residential deals. */
  tierLabel?: string | null
  /** Move size / bedroom count — shown for residential deals (e.g. "2_bedroom"). */
  moveSize?: string | null
  /** Pickup / from address — city is extracted and appended to all deal names. */
  fromAddress?: string | null
  /** Legacy: kept for call-site compatibility but no longer included in the deal name. */
  date?: string | null
  fallbackCode?: string | null
}): string {
  const cat = serviceCategory(opts.serviceType, opts.isPmMove)
  const city = extractCity(opts.fromAddress)
  const label = serviceTypeHumanLabel(opts.serviceType)

  if (cat === "b2b") {
    const biz = String(opts.businessName || "").trim()
    const person = joinName(opts.firstName, opts.lastName)
    const subject = biz || person
    return assembleParts(["[B2B]", subject, label, city], opts.fallbackCode ?? "B2B Deal")
  }

  if (cat === "pm") {
    const tenant = joinName(opts.firstName, opts.lastName)
    return assembleParts(["[PM]", tenant, city], opts.fallbackCode ?? "PM Deal")
  }

  // residential
  const person = joinName(opts.firstName, opts.lastName)
  const tier = formatTier(opts.tierLabel)
  const size = formatSize(opts.moveSize)
  return assembleParts([person, tier || label, size, city], opts.fallbackCode ?? "Residential Deal")
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function assembleParts(parts: (string | null | undefined)[], fallback: string): string {
  const joined = parts
    .map((x) => String(x ?? "").trim())
    .filter(Boolean)
    .join(" | ")
  return (joined.trim() || fallback).slice(0, 200)
}

function joinName(first?: string | null, last?: string | null): string {
  return [first, last]
    .map((x) => String(x || "").trim())
    .filter(Boolean)
    .join(" ")
}

function serviceTypeHumanLabel(serviceType: string | null | undefined): string {
  const st = String(serviceType || "").trim()
  if (!st) return ""
  return (
    SERVICE_TYPE_LABELS[st] ??
    st.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
  )
}
