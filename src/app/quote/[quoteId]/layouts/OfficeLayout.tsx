import {
  Buildings as Building2,
  MapPin,
  Calendar,
  Check,
  Users,
  Truck,
} from "@phosphor-icons/react";
import {
  type Quote,
  WINE,
  FOREST,
  TAX_RATE,
  fmtPrice,
  calculateDeposit,
} from "../quote-shared";
import {
  pickupLocationsFromQuote,
  dropoffLocationsFromQuote,
} from "@/lib/quotes/quote-address-display";
import {
  SIGNATURE_PAGE_BG,
  SIGNATURE_ON_SHELL,
  SIGNATURE_CTA,
} from "../signature-quote-ui";
import {
  premiumShellInk,
  type PremiumShellKind,
} from "../quote-premium-shell";
import { toTitleCase, formatAccessForDisplay } from "@/lib/format-text";
import { formatMoveDate } from "@/lib/date-format";
import { decideBookingPayment } from "@/lib/quotes/booking-payment-window";

interface TierData {
  price: number;
  deposit: number;
  tax: number;
  total: number;
  includes: string[];
  /** Per-tier crew. Priority scales above the lighter tiers; falls back to the
   *  quote-level office_crew for quotes generated before per-tier crew existed. */
  crew?: number;
}

interface Props {
  quote: Quote;
  tiers?: Record<string, TierData> | null;
  selectedTier?: string | null;
  onSelectTier?: (key: string) => void;
  recommendedTier?: string | null;
  onConfirm: () => void;
  confirmed: boolean;
  /** How the client sees the tier ladder.
   *   comparison         -- all three side-by-side (default)
   *   priority_featured  -- all three, but Priority is rendered first
   *                         as a hero card with the wine prominence
   *   priority_only      -- only the Priority card renders
   *  Mirror of residential's estate_featured / estate_only modes. */
  presentationMode?: "comparison" | "priority_featured" | "priority_only";
  /** Premium page shell (wine when Priority selected, green for Signature). The
   *  scope/crew sections below the cards adapt their ink so dark-on-dark text
   *  doesn't disappear on the deep shell. */
  premiumShellKind?: PremiumShellKind;
}

const OFFICE_TIER_ORDER = ["essential", "signature", "priority"] as const;
const TIER_LABEL: Record<string, string> = {
  essential: "Essential",
  signature: "Signature",
  priority: "Priority",
};
const TIER_TAGLINE: Record<string, string> = {
  essential: "Professionally wrapped, moved, and reassembled.",
  signature: "We handle your IT and hardware.",
  priority: "We handle everything. Your team unlocks the door.",
};

// Priority flies the wine card + shell (like residential Estate); Signature the
// deep-green card + shell; Essential stays light. Mirrors the residential tiers.
const PRIORITY_WINE_BG = `linear-gradient(155deg, ${WINE} 0%, #6B2848 42%, #3D1522 100%)`;

interface CardTheme {
  bg: string;
  fg: string;
  accent: string;
  muted: string;
  check: string;
  tagline: string;
  price: string;
  btnBg: string;
  btnFg: string;
  recTag: string;
}

function cardTheme(key: string): CardTheme {
  const sig = SIGNATURE_ON_SHELL;
  if (key === "priority") {
    return {
      bg: PRIORITY_WINE_BG,
      fg: "rgba(255,255,255,0.92)",
      accent: "rgba(255,255,255,0.96)",
      muted: "rgba(255,255,255,0.7)",
      check: "rgba(255,255,255,0.9)",
      tagline: "rgba(255,255,255,0.82)",
      price: "rgba(255,255,255,0.96)",
      btnBg: "rgba(255,255,255,0.95)",
      btnFg: WINE,
      recTag: "rgba(255,255,255,0.72)",
    };
  }
  if (key === "signature") {
    return {
      bg: SIGNATURE_PAGE_BG,
      fg: sig.body,
      accent: sig.primary,
      muted: sig.muted,
      check: sig.kicker,
      tagline: sig.body,
      price: sig.primary,
      btnBg: SIGNATURE_CTA,
      btnFg: "#FFFFFF",
      recTag: sig.kicker,
    };
  }
  return {
    bg: "#FFFFFF",
    fg: FOREST,
    accent: WINE,
    muted: `${FOREST}70`,
    check: FOREST,
    tagline: `${FOREST}b0`,
    price: WINE,
    btnBg: FOREST,
    btnFg: "#FFFFFF",
    recTag: "#492A1D",
  };
}

export default function OfficeLayout({
  quote,
  tiers,
  selectedTier,
  onSelectTier,
  recommendedTier,
  onConfirm,
  confirmed,
  presentationMode = "comparison",
  premiumShellKind = "none",
}: Props) {
  const f = quote.factors_applied as Record<string, unknown> | null;
  // Multi-stop: fold every stored pickup/dropoff so extra addresses render on
  // the client proposal instead of collapsing to a single from/to.
  const pickupStops = pickupLocationsFromQuote(f, quote.from_address, quote.from_access);
  const dropoffStops = dropoffLocationsFromQuote(f, quote.to_address, quote.to_access);
  const multiStop = pickupStops.length + dropoffStops.length > 2;
  const officeTiered =
    !!tiers && OFFICE_TIER_ORDER.every((k) => tiers[k] && tiers[k].price > 0);
  // Split tiers by presentation mode.
  //   comparison        -> all three side-by-side, no hero
  //   priority_featured -> Priority as HERO (one big card),
  //                        Essential + Signature in a collapsible
  //                        "Compare with other packages" below
  //   priority_only     -> Priority hero, nothing else (no compare)
  // Mirrors how residential estate_featured / estate_only work.
  const isPriorityFeatured =
    officeTiered && presentationMode === "priority_featured";
  const isPriorityOnly =
    officeTiered && presentationMode === "priority_only";
  const heroTiers: readonly string[] =
    !officeTiered
      ? OFFICE_TIER_ORDER
      : isPriorityOnly || isPriorityFeatured
        ? ["priority"]
        : OFFICE_TIER_ORDER;
  const compareTiers: readonly string[] = isPriorityFeatured
    ? ["essential", "signature"]
    : [];

  // When a premium shell is on (Priority = wine, Signature = green), the page
  // background is deep, so the scope/crew sections below the cards must use
  // light ink. On the default cream shell they stay dark.
  const ink = premiumShellInk(premiumShellKind);
  const headingColor = ink ? ink.primary : "#2C3E2D";
  const bodyColor = ink ? ink.body : FOREST;
  const mutedColor = ink ? ink.muted : `${FOREST}80`;
  const subtleColor = ink ? ink.subtle : `${FOREST}99`;
  const eyebrowColor = ink ? ink.muted : "#5C5853";
  const iconPrimary = ink ? ink.primary : WINE;
  const iconSecondary = ink ? ink.body : FOREST;
  const sectionBorderClass = ink ? "border-white/15" : "border-[var(--brd)]/30";
  const badgeBg = ink ? "rgba(255,255,255,0.10)" : `${FOREST}08`;

  const scopeItems = (
    [
      quote.from_access && {
        label: "Origin access",
        value:
          formatAccessForDisplay(quote.from_access) ??
          toTitleCase(quote.from_access),
      },
      quote.to_access && {
        label: "Destination access",
        value:
          formatAccessForDisplay(quote.to_access) ??
          toTitleCase(quote.to_access),
      },
      f?.office_unit_count != null && {
        label: "Items moving",
        value: `${f.office_unit_count}`,
      },
    ] as (false | null | undefined | { label: string; value: string })[]
  ).filter((x): x is { label: string; value: string } => !!x);

  const crew = (f?.office_crew as number | undefined) ?? null;
  const trucks = (f?.office_trucks as number | undefined) ?? null;
  const perTierDays = f?.office_per_tier_days as
    | Record<string, number>
    | undefined;

  const recTier = (recommendedTier ?? "priority").toLowerCase();

  return (
    <section className="mb-10 space-y-8">
      {/* Badge */}
      <div className="text-center">
        <div
          className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full"
          style={{ backgroundColor: badgeBg }}
        >
          <Building2 className="w-3.5 h-3.5" style={{ color: bodyColor }} />
          <span
            className="text-[11px] font-semibold tracking-wide uppercase"
            style={{ color: bodyColor }}
          >
            Commercial Relocation
          </span>
        </div>
      </div>

      {/* ── Tiered packages ── */}
      {officeTiered && tiers ? (
        <div>
          {/* Heading copy is presentation-mode aware. In priority_only
             the client sees a single card -- "Choose your package /
             Three flat-rate packages" framing reads as broken
             (operator caught on YG-30348: the line implies three
             cards but only Priority renders). Switch to the
             single-tier framing for this mode. */}
          <h2
            className="admin-section-h2 mb-1 text-center"
            style={{ color: headingColor }}
          >
            {isPriorityOnly ? "Your proposal" : "Choose your package"}
          </h2>
          <p
            className="text-[12px] text-center mb-5"
            style={{ color: mutedColor }}
          >
            {isPriorityOnly
              ? "The package your coordinator recommends for this move."
              : "Three flat-rate packages. The difference is how much your team does versus how much Yugo handles."}
          </p>
          <div
            className={`grid gap-4 ${
              heroTiers.length === 1
                ? "md:grid-cols-1 max-w-md mx-auto"
                : "md:grid-cols-3"
            }`}
          >
            {heroTiers.map((key) => {
              const t = tiers[key];
              if (!t) return null;
              const isSelected = selectedTier === key;
              const isRec = key === recTier;
              const isDark = key === "priority" || key === "signature";
              const th = cardTheme(key);

              // Additive includes: show the delta over the previous tier.
              // EXCEPT in priority_only mode -- when Priority is the only
              // visible card the client has no Signature card to read
              // "everything in" from, so the additive framing dangles. Show
              // Priority's full inclusion list as a standalone "Priority
              // includes:" block instead. Same fix residential made for
              // estate_only on 2026-06-27 (operator: "the client needs to
              // see everything, not 'plus' a card that isn't there").
              const showFullList = isPriorityOnly && key === "priority";
              const prevKey =
                showFullList
                  ? null
                  : key === "signature"
                    ? "essential"
                    : key === "priority"
                      ? "signature"
                      : null;
              const prevSet = new Set(prevKey ? tiers[prevKey]?.includes ?? [] : []);
              const shown = prevKey
                ? t.includes.filter(
                    (x) => !prevSet.has(x) && !x.startsWith("Professional crew"),
                  )
                : t.includes;

              return (
                <div
                  key={key}
                  className="relative flex flex-col overflow-hidden rounded-none"
                  style={{
                    background: th.bg,
                    // A faint edge keeps dark cards distinct when the page shell
                    // is the same family (e.g. wine Priority card on wine shell).
                    border: isDark
                      ? "1px solid rgba(255,255,255,0.14)"
                      : "1px solid rgba(44,62,45,0.10)",
                    boxShadow: isSelected
                      ? "0 12px 40px rgba(44,62,45,0.18)"
                      : "0 2px 16px rgba(44,62,45,0.07)",
                    outline: isSelected
                      ? `2px solid ${isDark ? "#FFFFFF" : FOREST}`
                      : "none",
                  }}
                >
                  <div className="p-6 flex flex-col h-full">
                    <div className="flex items-center justify-between gap-2">
                      <h3
                        className="text-[15px] font-bold uppercase tracking-[0.12em] leading-none [font-family:var(--font-body)]"
                        style={{ color: th.accent }}
                      >
                        {TIER_LABEL[key]}
                        {isRec && (
                          <span
                            className="ml-1.5 text-[8px] align-baseline tracking-[0.12em]"
                            style={{ color: th.recTag }}
                          >
                            · RECOMMENDED
                          </span>
                        )}
                      </h3>
                    </div>

                    <p
                      className="text-[12px] mt-3 leading-relaxed min-h-[34px]"
                      style={{ color: th.tagline }}
                    >
                      {TIER_TAGLINE[key]}
                    </p>

                    <p
                      className="font-hero text-[30px] mt-3 leading-none tabular-nums"
                      style={{ color: th.price }}
                    >
                      {fmtPrice(t.price)}
                    </p>
                    <p className="text-[11px] mt-1 tabular-nums" style={{ color: th.muted }}>
                      +{fmtPrice(t.tax)} HST · Total {fmtPrice(t.total)}
                    </p>
                    {perTierDays?.[key] != null && (
                      <p className="text-[10px] mt-0.5" style={{ color: th.muted }}>
                        {perTierDays[key]} day{perTierDays[key] === 1 ? "" : "s"}
                        {(t.crew ?? crew) ? ` · crew of ${t.crew ?? crew}` : ""}
                      </p>
                    )}

                    <div className="mt-4 space-y-2 flex-1">
                      {prevKey ? (
                        <p
                          className="text-[10px] font-bold uppercase tracking-[0.1em]"
                          style={{ color: th.muted }}
                        >
                          Everything in {TIER_LABEL[prevKey]}, plus
                        </p>
                      ) : showFullList ? (
                        <p
                          className="text-[10px] font-bold uppercase tracking-[0.1em]"
                          style={{ color: th.muted }}
                        >
                          {TIER_LABEL[key]} includes
                        </p>
                      ) : null}
                      {shown.map((item, i) => (
                        <div key={i} className="flex items-start gap-2">
                          <Check
                            className="w-3.5 h-3.5 shrink-0 mt-0.5"
                            style={{ color: th.check }}
                          />
                          <span
                            className="text-[12px] leading-snug"
                            style={{ color: th.fg }}
                          >
                            {item}
                          </span>
                        </div>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => onSelectTier?.(key)}
                      className="mt-6 w-full py-3 rounded-none border-0 text-[10px] font-bold tracking-[0.12em] uppercase transition-opacity hover:opacity-90"
                      style={{ backgroundColor: th.btnBg, color: th.btnFg }}
                    >
                      {isSelected ? (
                        <span className="flex items-center justify-center gap-1.5">
                          <Check className="w-3.5 h-3.5" /> Selected
                        </span>
                      ) : (
                        `Select ${TIER_LABEL[key]}`
                      )}
                    </button>
                    <p className="text-[10px] mt-2 text-center" style={{ color: th.muted }}>
                      {fmtPrice(t.deposit)} deposit · balance 48h before service
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* ── Compare with other packages — priority_featured only ──
             Renders Essential + Signature as smaller secondary cards
             below the Priority hero. Mirrors residential
             estate_featured's compare-row. */}
          {compareTiers.length > 0 && (
            <div className="mt-8">
              <p
                className="text-[10px] font-bold uppercase tracking-[0.14em] mb-3 text-center"
                style={{ color: mutedColor }}
              >
                Compare with other packages
              </p>
              <div className="grid md:grid-cols-2 gap-3">
                {compareTiers.map((key) => {
                  const t = tiers[key];
                  if (!t) return null;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => onSelectTier?.(key)}
                      className="text-left p-4 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 transition-colors"
                    >
                      <div className="flex items-baseline justify-between gap-2 mb-1">
                        <span
                          className="text-[12px] font-bold uppercase tracking-[0.12em]"
                          style={{ color: bodyColor }}
                        >
                          {TIER_LABEL[key]}
                        </span>
                        <span
                          className="text-[18px] font-bold tabular-nums"
                          style={{ color: bodyColor }}
                        >
                          {fmtPrice(t.price)}
                        </span>
                      </div>
                      <p
                        className="text-[11px] leading-snug"
                        style={{ color: mutedColor }}
                      >
                        {TIER_TAGLINE[key]}
                      </p>
                      <p
                        className="text-[10px] mt-2"
                        style={{ color: subtleColor }}
                      >
                        {fmtPrice(t.deposit)} deposit · {t.includes.length}{" "}
                        inclusions · Tap to switch
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : null}

      {/* ── Your Move Includes (priority_featured only) ──
         In priority_featured the hero card shows only the delta over
         Signature ("Everything in Signature, plus...") so the full
         list still needs to render below. In priority_only the hero
         already shows the FULL Priority list (see showFullList logic
         above), so this section would just repeat the same 16
         bullets a few hundred pixels later. Operator caught the
         duplication on YG-30348. Gate tightened to priority_featured
         only; comparison mode still suppressed since the
         side-by-side cards already cover it. */}
      {officeTiered &&
        isPriorityFeatured &&
        tiers.priority && (
          <div className={`pt-8 border-t ${sectionBorderClass}`}>
            <div className="text-center mb-6">
              <p
                className="text-[10px] font-bold uppercase tracking-[0.2em] mb-2"
                style={{ color: mutedColor }}
              >
                Move inclusions
              </p>
              <h2
                className="admin-section-h2"
                style={{ color: headingColor }}
              >
                Your Office Move Includes
              </h2>
              <p
                className="text-[12px] mt-1.5"
                style={{ color: mutedColor }}
              >
                Every detail, handled.
              </p>
            </div>
            <ul className="mx-auto max-w-3xl grid sm:grid-cols-2 gap-x-6 gap-y-2.5">
              {tiers.priority.includes.map((inc, i) => (
                <li
                  key={`pri-inc-${i}`}
                  className="flex items-start gap-2.5"
                >
                  <Check
                    className="w-4 h-4 shrink-0 mt-0.5"
                    style={{ color: iconPrimary }}
                  />
                  <span
                    className="text-[13px] leading-relaxed"
                    style={{ color: bodyColor }}
                  >
                    {inc}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

      {/* ── Day-by-day timeline (Priority hero modes only) ──
         Phased breakdown of what happens on each day of the move.
         Drives off perTierDays.priority -- 1 / 2 / 3+ day moves
         each get a tailored timeline. Pattern mirrors residential
         Estate's multi-day plan. Suppressed for comparison mode
         since the side-by-side card already shows the day count. */}
      {officeTiered &&
        (isPriorityOnly || isPriorityFeatured) &&
        (() => {
          const days = Math.max(1, Math.floor(perTierDays?.priority ?? 1));
          // Phase templates by total day count.
          const phases: Array<{ day: string; title: string; body: string }> =
            days >= 3
              ? [
                  {
                    day: "Day 1",
                    title: "Pack & prep",
                    body: "Our team packs every box, every item. IT hardware photographed, labeled, and pre-staged. Floor and entryway protection installed at both addresses.",
                  },
                  {
                    day: "Day 2",
                    title: "Move day",
                    body: "Full crew transports everything to the new space. IT and furniture placed per your floor plan. On-site project manager runs the entire day.",
                  },
                  {
                    day: "Day 3",
                    title: "Unpack & set up",
                    body: "Boxes unpacked, contents placed in your new space. IT plugged in and tested. Packing materials and debris removed from both sites.",
                  },
                ]
              : days === 2
                ? [
                    {
                      day: "Day 1",
                      title: "Pack & IT prep",
                      body: "Our team packs every box and item. IT hardware photographed, labeled, and prepped for transport. Floor and entryway protection installed at the origin.",
                    },
                    {
                      day: "Day 2",
                      title: "Move & set up",
                      body: "Full transport to the new space. IT and furniture placed per your floor plan. Unpacking and on-site cleanup. On-site project manager runs the whole day.",
                    },
                  ]
                : [
                    {
                      day: "Move day",
                      title: "Single-day office relocation",
                      body: "Our team arrives, packs, transports, and sets up the new space within a single working day. IT and furniture placed per your floor plan, packing debris removed before we leave.",
                    },
                  ];
          return (
            <div className={`pt-8 border-t ${sectionBorderClass}`}>
              <div className="text-center mb-6">
                <p
                  className="text-[10px] font-bold uppercase tracking-[0.2em] mb-2"
                  style={{ color: mutedColor }}
                >
                  Move plan
                </p>
                <h2
                  className="admin-section-h2"
                  style={{ color: headingColor }}
                >
                  What each day looks like
                </h2>
                <p
                  className="text-[12px] mt-1.5"
                  style={{ color: mutedColor }}
                >
                  Phased so your business keeps running.
                </p>
              </div>
              <div
                className={`mx-auto max-w-3xl grid gap-3 ${
                  phases.length === 1
                    ? "md:grid-cols-1"
                    : phases.length === 2
                      ? "md:grid-cols-2"
                      : "md:grid-cols-3"
                }`}
              >
                {phases.map((p, i) => (
                  <div
                    key={`day-${i}`}
                    className={`rounded-lg p-4 border ${sectionBorderClass}`}
                  >
                    <p
                      className="text-[10px] font-bold uppercase tracking-[0.14em] mb-1"
                      style={{ color: iconPrimary }}
                    >
                      {p.day}
                    </p>
                    <p
                      className="text-[14px] font-bold mb-2"
                      style={{ color: headingColor }}
                    >
                      {p.title}
                    </p>
                    <p
                      className="text-[12px] leading-relaxed"
                      style={{ color: bodyColor }}
                    >
                      {p.body}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          );
        })()}

      {/* ── Scope of Work ── */}
      <div className={`pt-6 border-t ${sectionBorderClass}`}>
        <h2 className="admin-section-h2 mb-4" style={{ color: headingColor }}>
          Scope of work
        </h2>
        <div className="grid sm:grid-cols-2 gap-3">
          {multiStop ? (
            <>
              {pickupStops.map((p, i) => (
                <div key={`pk-${i}`} className="flex items-start gap-3">
                  <MapPin className="w-4 h-4 shrink-0 mt-0.5" style={{ color: iconPrimary }} />
                  <div>
                    <p
                      className="text-[9px] font-bold tracking-[0.14em] uppercase"
                      style={{ color: eyebrowColor }}
                    >
                      {pickupStops.length > 1 ? `From ${i + 1}` : "From"}
                    </p>
                    <p className="text-[12px] font-medium" style={{ color: bodyColor }}>
                      {p.address}
                    </p>
                  </div>
                </div>
              ))}
              {dropoffStops.map((p, i) => (
                <div key={`dp-${i}`} className="flex items-start gap-3">
                  <MapPin className="w-4 h-4 shrink-0 mt-0.5" style={{ color: iconSecondary }} />
                  <div>
                    <p
                      className="text-[9px] font-bold tracking-[0.14em] uppercase"
                      style={{ color: eyebrowColor }}
                    >
                      {dropoffStops.length > 1 ? `To ${i + 1}` : "To"}
                    </p>
                    <p className="text-[12px] font-medium" style={{ color: bodyColor }}>
                      {p.address}
                    </p>
                  </div>
                </div>
              ))}
            </>
          ) : (
            <>
              <div className="flex items-start gap-3">
                <MapPin className="w-4 h-4 shrink-0 mt-0.5" style={{ color: iconPrimary }} />
                <div>
                  <p
                    className="text-[9px] font-bold tracking-[0.14em] uppercase"
                    style={{ color: eyebrowColor }}
                  >
                    From
                  </p>
                  <p className="text-[12px] font-medium" style={{ color: bodyColor }}>
                    {quote.from_address}
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <MapPin className="w-4 h-4 shrink-0 mt-0.5" style={{ color: iconSecondary }} />
                <div>
                  <p
                    className="text-[9px] font-bold tracking-[0.14em] uppercase"
                    style={{ color: eyebrowColor }}
                  >
                    To
                  </p>
                  <p className="text-[12px] font-medium" style={{ color: bodyColor }}>
                    {quote.to_address}
                  </p>
                </div>
              </div>
            </>
          )}
        </div>

        {scopeItems.length > 0 && (
          <div className={`mt-4 pt-4 border-t ${sectionBorderClass}`}>
            <table className="w-full text-[12px]">
              <tbody>
                {scopeItems.map((item, i) => (
                  <tr
                    key={i}
                    className={i > 0 ? `border-t ${sectionBorderClass}` : ""}
                  >
                    <td className="py-2 font-medium" style={{ color: bodyColor }}>
                      {item.label}
                    </td>
                    <td className="py-2 text-right" style={{ color: mutedColor }}>
                      {item.value}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── Crew & logistics ── */}
      {(crew || trucks || quote.move_date) && (
        <div className={`pt-6 border-t ${sectionBorderClass}`}>
          <h2 className="admin-section-h2 mb-4" style={{ color: headingColor }}>
            Crew &amp; logistics
          </h2>
          <div className="grid grid-cols-3 gap-4 text-center">
            <div>
              <Users className="w-5 h-5 mx-auto mb-1.5" style={{ color: iconPrimary }} />
              <p className="text-[13px] font-bold" style={{ color: bodyColor }}>
                {(() => {
                  // Show the crew for the tier the client is looking at (Priority
                  // carries a larger crew than the lighter tiers), falling back to
                  // the quote-level office_crew for pre-per-tier-crew quotes.
                  const activeTier = (selectedTier ?? recommendedTier ?? "priority").toLowerCase();
                  return tiers?.[activeTier]?.crew ?? crew ?? 4;
                })()}{" "}
                crew
              </p>
              <p className="text-[10px]" style={{ color: subtleColor }}>
                Commercial team
              </p>
            </div>
            <div>
              <Truck className="w-5 h-5 mx-auto mb-1.5" style={{ color: iconSecondary }} />
              <p className="text-[13px] font-bold" style={{ color: bodyColor }}>
                {trucks ?? 1} truck{(trucks ?? 1) === 1 ? "" : "s"}
              </p>
              <p className="text-[10px]" style={{ color: subtleColor }}>
                Fleet on site
              </p>
            </div>
            <div>
              <Calendar className="w-5 h-5 mx-auto mb-1.5" style={{ color: iconSecondary }} />
              <p className="text-[13px] font-bold" style={{ color: bodyColor }}>
                {(() => {
                  if (!quote.move_date) return "TBD";
                  // Multi-day moves: show a range (Jul 11 - Jul 12)
                  // instead of just the start date. Driven by
                  // perTierDays for the active tier so a 2-day
                  // priority quote reads "Jul 11 - Jul 12" instead
                  // of the misleading single "Jul 11". Operator
                  // caught on YG-30348.
                  const activeTier = (selectedTier ?? recommendedTier ?? "priority").toLowerCase();
                  const days = Math.max(
                    1,
                    Math.floor(perTierDays?.[activeTier] ?? 1),
                  );
                  const start = formatMoveDate(quote.move_date);
                  if (days <= 1) return start;
                  // Parse the move_date as a UTC date and add (days-1).
                  // move_date is stored as YYYY-MM-DD; treat as local
                  // calendar date and step forward.
                  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(
                    String(quote.move_date),
                  );
                  if (!m) return start;
                  const y = Number(m[1]);
                  const mo = Number(m[2]) - 1;
                  const d = Number(m[3]) + (days - 1);
                  const endDate = new Date(y, mo, d);
                  const endIso = `${endDate.getFullYear()}-${String(endDate.getMonth() + 1).padStart(2, "0")}-${String(endDate.getDate()).padStart(2, "0")}`;
                  const end = formatMoveDate(endIso);
                  return `${start} - ${end}`;
                })()}
              </p>
              <p className="text-[10px]" style={{ color: subtleColor }}>
                Move dates
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ── Legacy single-price fallback (no tiers) ── */}
      {!officeTiered &&
        (() => {
          const price = quote.custom_price ?? 0;
          const tax = Math.round(price * TAX_RATE);
          // 48h-window guard: if the move is booked inside the full-
          // payment window, force the full tax-inclusive amount so the
          // Investment Summary "Deposit" line can't misrepresent what
          // will be charged.
          const officeBookingDecision = decideBookingPayment({
            moveDate: quote.move_date,
            deposit: calculateDeposit("office_move", price),
            grandTotal: price + tax,
          });
          const deposit = officeBookingDecision.requireFullPayment
            ? price + tax
            : calculateDeposit("office_move", price);
          return (
            <div
              className="bg-white rounded-2xl border-2 shadow-sm overflow-hidden"
              style={{ borderColor: FOREST }}
            >
              <div
                className="px-5 py-4 border-b border-[#E2DDD5]"
                style={{ backgroundColor: `${FOREST}08` }}
              >
                <h2
                  className="font-heading text-[13px] font-bold tracking-wider uppercase"
                  style={{ color: WINE }}
                >
                  Investment Summary
                </h2>
              </div>
              <div className="p-5 md:p-6">
                <div
                  className="border-t-2 pt-4 text-center"
                  style={{ borderColor: `${FOREST}30` }}
                >
                  <p className="font-hero text-[36px] md:text-[42px]" style={{ color: WINE }}>
                    {fmtPrice(price)}
                  </p>
                  <p className="text-[12px] mt-1" style={{ color: `${FOREST}70` }}>
                    +{fmtPrice(tax)} HST &middot; Total {fmtPrice(price + tax)}
                  </p>
                  <button
                    type="button"
                    onClick={onConfirm}
                    className={`mt-5 w-full max-w-xs mx-auto py-3.5 rounded-none border-0 text-[10px] font-bold tracking-[0.12em] uppercase text-white transition-opacity hover:opacity-90 ${
                      confirmed ? "opacity-80" : ""
                    }`}
                    style={{ backgroundColor: FOREST }}
                  >
                    {confirmed ? (
                      <span className="flex items-center justify-center gap-2">
                        <Check className="w-4 h-4" /> Selected
                      </span>
                    ) : (
                      `Proceed · ${fmtPrice(deposit)} Deposit`
                    )}
                  </button>
                  <p className="text-[10px] mt-2" style={{ color: `${FOREST}50` }}>
                    {price < 5000 ? "25%" : "30%"} deposit · Balance due 48 hours
                    before your service
                  </p>
                </div>
              </div>
            </div>
          );
        })()}
    </section>
  );
}
