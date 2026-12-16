import { getClientEmailFooterTrs } from "@/lib/email/client-email-footer";
import {
  EMAIL_SANS_STACK,
  EMAIL_FOREST,
  EMAIL_FOREST_RULE,
  EMAIL_PREMIUM_ISLAND,
  EMAIL_PREMIUM_PAGE,
  EMAIL_PREMIUM_TABLE_HEAD,
  EMAIL_WINE,
  EMAIL_QUOTE_EXPIRY_BG,
  EMAIL_QUOTE_EXPIRY_BORDER,
  EMAIL_QUOTE_EXPIRY_TEXT,
  EMAIL_TIER_BODY_TEXT,
  EMAIL_TIER_ESTATE_ACCENT,
  EMAIL_TIER_ESTATE_BG,
  EMAIL_TIER_ESSENTIAL_BG,
  EMAIL_TIER_ESSENTIAL_BORDER,
  EMAIL_TIER_INK,
  EMAIL_TIER_ON_DARK,
  EMAIL_TIER_SIGNATURE_BG,
  EMAIL_TIER_SIGNATURE_BORDER_MUTED,
  emailPrimaryCtaStyle,
} from "@/lib/email/email-brand-tokens";
import { emailNestedKvRow } from "@/lib/email/email-kv-layout";
import { emailMapLinkHtml, escapeHtmlEmail } from "@/lib/email/email-link-utils";
import { getClientSupportEmail } from "@/lib/email/client-support-email";
import {
  EMAIL_LOGO_BLACK_W,
  EMAIL_LOGO_BLACK_H,
  getEmailLogoWineUrl,
} from "@/lib/email-templates";
import {
  EMAIL_FLUID_MAX_WIDTH_PX,
  getEmailResponsiveCss,
  getOutlookMsoHeadBlock,
  wrapOutlookFluidHybridInner,
} from "@/lib/email/email-responsive-css";
import { formatCurrencyEmail, formatCurrency } from "@/lib/format-currency";
import { formatAccessForDisplay } from "@/lib/format-text";
import {
  TIER_LABELS as DISPLAY_TIER_LABELS,
  displayLabel,
} from "@/lib/displayLabels";
import {
  getB2BQuoteHero,
  quoteEmailCrewLine,
} from "@/lib/quotes/b2b-quote-copy";
import { B2B_INCLUDED_COVERAGE } from "@/lib/quotes/b2b-coverage-and-terms";

/* Typography: hero = Instrument Serif + Georgia; light cream shell + wine wordmark (readable in light & dark mail clients). */
/* ─── Light shell (main quote letter — wine logo, WCAG-friendly on cream) ─── */
const SHELL_PAGE = EMAIL_PREMIUM_PAGE;
/** Warm cream card face — matches web quote islands. */
const SHELL_INNER = EMAIL_PREMIUM_ISLAND;
const SHELL_BORDER = EMAIL_FOREST_RULE;
const SHELL_TX = "#2A2523";
const SHELL_TX2 = "#3E4D40";
const SHELL_TX3 = "#5A6B5E";
/** Wine kicker on cream (was illegible light grey on white / inverted clients). */
const SHELL_EYEBROW = `font-family:${EMAIL_SANS_STACK};font-size:12px;font-weight:700;color:${EMAIL_WINE};letter-spacing:0.08em;text-transform:uppercase;`;

/* ─── Wine inset cards (labour/bin/price blocks on cream page) ─── */
const CARD = EMAIL_WINE;
const ACCENT_CREAM = "#EDE6DC";
const ACCENT_OFF_WHITE = "#F5F0E8";
const ACCENT_ROSE = "#D4AAB5";
const ACCENT_ROSE_MUTED = "#B88998";
const DARK_TX = "#F0EDE8";
const DARK_TX2 = "#A8A29C";
const DARK_TX3 = "#8A8580";
/** Near-black for small UI on tier badges (text on accent). */
const PAGE_INK = "#0A0A0A";

/** Kicker on dark inset cards only. */
const DARK_CARD_EYEBROW = `font-family:${EMAIL_SANS_STACK};font-size:12px;font-weight:700;color:${ACCENT_CREAM};letter-spacing:0px;text-transform:uppercase;`;

const EMAIL_TIER_LABELS: Record<string, string> = { ...DISPLAY_TIER_LABELS };

const MOVE_SIZE_LABELS: Record<string, string> = {
  studio: "Studio",
  "1br": "1 Bedroom",
  "2br": "2 Bedroom",
  "3br": "3 Bedroom",
  "4br": "4 Bedroom",
  "5br_plus": "5+ Bedroom",
  partial: "Partial Move",
};

function formatMoveSize(raw: string | null | undefined): string {
  if (!raw) return "";
  return MOVE_SIZE_LABELS[raw] ?? displayLabel(raw);
}

/* Truck slugs surface in residential / event quote emails. Render
   them as plain human labels so clients never see "sprinter" or "26ft"
   in their inbox. The Sprinter is branded "Extended Sprinter van" on
   the client quote page (see TRUCK_LUXURY in QuotePageClient.tsx) — we
   mirror that here for consistency. */
const TRUCK_DISPLAY_LABELS: Record<string, string> = {
  sprinter: "Extended Sprinter van",
  "16ft": "16ft truck",
  "20ft": "20ft truck",
  "24ft": "24ft truck",
  "26ft": "26ft truck",
};

function formatTruckSize(raw: string | null | undefined): string {
  if (!raw) return "";
  const key = String(raw).toLowerCase().trim();
  return TRUCK_DISPLAY_LABELS[key] ?? displayLabel(raw);
}

/* ─── Shared layout wrapper ─── */

const INSTRUMENT_SERIF_LINK =
  "https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&display=swap";

/* Embedded @font-face so Instrument Serif loads in clients that block external stylesheets (e.g. Gmail). */
const INSTRUMENT_SERIF_FACE = `
@font-face {
  font-family: 'Instrument Serif';
  font-style: normal;
  font-weight: 400;
  font-display: swap;
  src: url(https://fonts.gstatic.com/s/instrumentserif/v5/jizBRFtNs2ka5fXjeivQ4LroWlx-6zUTjnTLgNs.woff2) format('woff2');
  unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
}
@font-face {
  font-family: 'Instrument Serif';
  font-style: italic;
  font-weight: 400;
  font-display: swap;
  src: url(https://fonts.gstatic.com/s/instrumentserif/v5/jizHRFtNs2ka5fXjeivQ4LroWlx-6zAjjH7Motmp5g.woff2) format('woff2');
  unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
}`;

function quoteEmailLayout(innerHtml: string): string {
  const logoUrl = getEmailLogoWineUrl();

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="color-scheme" content="only light" />
  <meta name="supported-color-schemes" content="light" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <link href="${INSTRUMENT_SERIF_LINK}" rel="stylesheet" />
  <style type="text/css">
    ${INSTRUMENT_SERIF_FACE}
    :root, html { color-scheme: only light; }
    .yugo-quote-body { color-scheme: only light; }
    /* Apple Mail / iOS “dark” mail view, lock surfaces to our light palette (no auto-invert). */
    @media (prefers-color-scheme: dark) {
      .yugo-quote-body {
        background-color: ${SHELL_PAGE} !important;
        color: ${SHELL_TX} !important;
        -webkit-text-fill-color: ${SHELL_TX} !important;
      }
      table.yugo-quote-page { background-color: ${SHELL_PAGE} !important; }
      table.yugo-quote-page > tbody > tr > td { background-color: ${SHELL_PAGE} !important; }
      table.yugo-quote-card,
      table.yugo-quote-card > tbody > tr > td { background-color: ${SHELL_INNER} !important; }
      td.eq-inner {
        background-color: ${SHELL_INNER} !important;
        color: ${SHELL_TX} !important;
        -webkit-text-fill-color: ${SHELL_TX} !important;
      }
      td.yugo-quote-expiry-bar {
        background-color: ${EMAIL_QUOTE_EXPIRY_BG} !important;
        border-top: 1px solid ${EMAIL_QUOTE_EXPIRY_BORDER} !important;
        border-bottom: 1px solid ${EMAIL_QUOTE_EXPIRY_BORDER} !important;
      }
      td.yugo-tier-es {
        background-color: ${EMAIL_TIER_ESSENTIAL_BG} !important;
      }
      td.yugo-tier-sig {
        background-color: ${EMAIL_TIER_SIGNATURE_BG} !important;
      }
      td.yugo-tier-est {
        background-color: ${EMAIL_TIER_ESTATE_BG} !important;
      }
      .yugo-quote-body img,
      table.yugo-quote-page img {
        filter: none !important;
        -webkit-filter: none !important;
      }
    }
    /* Wine panel ink-lock, runs in BOTH light and dark mode because some
       email clients (e.g. Gmail Android, Outlook on Mac) inject color-shift
       rules unconditionally. Forces every descendant of .yugo-on-wine to
       cream so the $price/label never disappears into the wine background. */
    .yugo-on-wine,
    .yugo-on-wine * {
      color: #F5EEE6 !important;
      -webkit-text-fill-color: #F5EEE6 !important;
    }
    .yugo-on-wine a {
      color: #F5EEE6 !important;
      -webkit-text-fill-color: #F5EEE6 !important;
      text-decoration: underline !important;
    }
    ${getEmailResponsiveCss()}
  </style>
  ${getOutlookMsoHeadBlock()}
</head>
<body class="yugo-quote-body" style="margin:0;padding:0;background-color:${SHELL_PAGE};color:${SHELL_TX};-webkit-text-fill-color:${SHELL_TX};color-scheme:only light;">
${wrapOutlookFluidHybridInner(
  `
<table class="yugo-quote-page" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${SHELL_PAGE}" style="background-color:${SHELL_PAGE};color-scheme:only light;">
  <tr>
    <td class="email-outer-gutter" align="center" bgcolor="${SHELL_PAGE}" style="padding:24px 16px 0;background-color:${SHELL_PAGE};color-scheme:only light;">
      <table class="yugo-quote-card email-fluid-inner" width="100%" cellpadding="0" cellspacing="0" border="0" align="center" bgcolor="${SHELL_INNER}" style="max-width:600px;width:100%;background-color:${SHELL_INNER};border:1px solid ${SHELL_BORDER};color-scheme:only light;">
        <tr>
          <td class="eq-inner email-content-pad" bgcolor="${SHELL_INNER}" style="padding:32px 36px 40px;background-color:${SHELL_INNER};color:${SHELL_TX};-webkit-text-fill-color:${SHELL_TX};font-family:${EMAIL_SANS_STACK};color-scheme:only light;">
            <div class="eq-hdr" align="center" style="margin:0 0 20px;">
              <img src="${logoUrl}" alt="Yugo" width="${EMAIL_LOGO_BLACK_W}" height="${EMAIL_LOGO_BLACK_H}" style="display:block;max-width:${EMAIL_LOGO_BLACK_W}px;height:auto;border:0;margin:0 auto;-webkit-filter:none !important;filter:none !important;" />
            </div>
            ${innerHtml}
          </td>
        </tr>
      </table>
    </td>
  </tr>
  ${getClientEmailFooterTrs({
    whyReceiving: "quote",
    spacerBackground: SHELL_PAGE,
  })}
</table>
`,
  EMAIL_FLUID_MAX_WIDTH_PX,
  SHELL_PAGE,
)}
</body>
</html>`;
}

/* ─── Types ─── */

export interface QuoteTier {
  label: string;
  price: number;
  includes: string[];
}

export interface QuoteTemplateData {
  clientName: string;
  quoteId: string;
  quoteUrl: string;
  serviceType: string;
  expiresAt?: string | null;
  fromAddress?: string;
  toAddress?: string;
  fromAccess?: string | null;
  toAccess?: string | null;
  /** Multi-stop pickup / drop-off (from quote factors); when multiple, email shows every stop. */
  pickupLocations?: { address: string; access?: string | null }[];
  dropoffLocations?: { address: string; access?: string | null }[];
  moveDate?: string | null;
  /** Client-facing arrival time frame (quote.arrival_window, else preferred_time).
   *  Shown under the date on move proposals when set. */
  arrivalWindow?: string | null;
  moveSize?: string | null;
  companyName?: string | null;
  itemDescription?: string | null;
  itemCategory?: string | null;
  projectType?: string | null;
  distance?: string | null;
  /** Crew size (e.g. 3 movers) for residential/long distance */
  estCrewSize?: number | null;
  /** Estimated hours for the move */
  estHours?: number | null;
  /** Truck size label when available (e.g. 20ft truck) */
  truckSize?: string | null;
  tiers?: Record<string, QuoteTier> | null;
  customPrice?: number | null;
  coordinatorName?: string | null;
  coordinatorPhone?: string | null;
  recommendedTier?: string | null;
  /** Office only: number of days for the recommended tier. Drives the
   *  multi-day date range render (Jul 11 – Jul 12 instead of single
   *  Jul 11). Read from factors.office_per_tier_days[recommended] in
   *  the send route. */
  officeDayCount?: number | null;
  /**
   * Client-facing presentation layout. Read from
   * quotes.presentation_mode. Drives the residential email:
   *   comparison       — all three tiers shown equally
   *   estate_featured  — Estate hero, others collapsed below
   *   estate_only      — Estate only, recommendation note up top
   * Defaults to 'comparison' when unset.
   */
  presentationMode?:
    | "comparison"
    | "estate_featured"
    | "estate_only"
    | null;
  // Event
  eventName?: string | null;
  eventReturnDate?: string | null;
  eventDeliveryCharge?: number | null;
  eventSetupFee?: number | null;
  eventReturnCharge?: number | null;
  /** Per-leg rows for multi-event emails */
  eventLegBlocks?: {
    label: string;
    deliveryDay: string;
    returnDay: string;
    origin: string;
    venue: string;
    crewLine: string;
    delivery: number;
    ret: number;
    legSubtotal: number;
    sameDay?: boolean;
  }[];
  eventDeposit?: number | null;
  // Labour Only
  labourCrewSize?: number | null;
  labourHours?: number | null;
  labourRate?: number | null;
  labourVisits?: number | null;
  labourDescription?: string | null;
  // B2B One-Off
  b2bBusinessName?: string | null;
  b2bItems?: string | null;
  b2bVerticalCode?: string | null;
  /** Matches `factors_applied.b2b_handling_type` for commercial quote emails. */
  b2bHandlingType?: string | null;
  /** `factors_applied.b2b_payment_method`. "invoice" = approved partner on invoice terms;
   *  every other value (or null) is a one-off that pays in full at booking. */
  b2bPaymentMethod?: string | null;
  /** `factors_applied.b2b_invoice_terms` — net_15 | net_30 | on_completion. Drives
   *  the invoice-terms line so the email reflects the chosen term, not hardcoded Net 30. */
  b2bInvoiceTerms?: string | null;
  /** `factors_applied.b2b_delivery_window` — the delivery time frame (e.g. "Morning (9:00 AM, 11:00 AM)"). */
  b2bDeliveryWindow?: string | null;
  // Bin rental
  binBundleLabel?: string | null;
  binDropOffDate?: string | null;
  binPickupDate?: string | null;
  binMoveDate?: string | null;
  binDeliveryAddress?: string | null;
  binPickupAddress?: string | null;
  binLineItems?: { label: string; amount: number }[] | null;
  binSubtotal?: number | null;
  binTax?: number | null;
  binGrandTotal?: number | null;
  /** Bullet lines for bin rental "what's included" */
  binIncludeLines?: string[] | null;
}

/* ─── Building blocks ─── */

function dateDisplay(dateStr: string | null | undefined): string {
  if (!dateStr) return "To be confirmed";
  return new Date(dateStr + "T12:00:00").toLocaleDateString("en-CA", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "America/Toronto",
  });
}

/** Office: render Jul 11 - Jul 12 when the tier spans multiple days.
 *  Single-day moves fall back to the existing single-date format. */
function officeMoveDateDisplay(
  dateStr: string | null | undefined,
  dayCount: number | null | undefined,
): string {
  if (!dateStr) return "To be confirmed";
  const days = Math.max(1, Math.floor(dayCount ?? 1));
  const start = dateDisplay(dateStr);
  if (days <= 1) return start;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!m) return start;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]) + (days - 1);
  const end = new Date(y, mo, d);
  const endIso = `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, "0")}-${String(end.getDate()).padStart(2, "0")}`;
  return `${start} - ${dateDisplay(endIso)}`;
}

function expiryNote(expiresAt: string | null | undefined): string {
  if (!expiresAt) return "";
  const d = new Date(expiresAt);
  const formatted = d.toLocaleDateString("en-CA", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "America/Toronto",
  });
  const textStyle = `font-size:13px;color:${EMAIL_QUOTE_EXPIRY_TEXT} !important;-webkit-text-fill-color:${EMAIL_QUOTE_EXPIRY_TEXT};font-weight:600;line-height:1.55;`;
  const boxStyle = `background-color:${EMAIL_QUOTE_EXPIRY_BG};border-top:1px solid ${EMAIL_QUOTE_EXPIRY_BORDER};border-bottom:1px solid ${EMAIL_QUOTE_EXPIRY_BORDER};padding:14px 16px;`;
  return `
    <table cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 28px;">
      <tr>
        <td class="yugo-quote-expiry-bar" style="${boxStyle}">
          <span style="${textStyle}">This quote expires on ${formatted}. Book now to secure your rate.</span>
        </td>
      </tr>
    </table>
  `;
}

function ctaButton(url: string, label: string, sub?: string): string {
  const font = EMAIL_SANS_STACK;
  return `
    <table cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:28px 0 8px;">
      <tr>
        <td align="center">
          <a href="${url}" style="${emailPrimaryCtaStyle(font, "block")}">${label.toUpperCase()}</a>
        </td>
      </tr>
    </table>
    <p style="font-size:10px;color:${SHELL_TX3};text-align:center;margin:0 0 24px;letter-spacing:0.02em;">${sub ?? "Booking takes less than two minutes"}</p>
  `;
}

function whyYugoBlock(): string {
  const items = [
    [
      "Transparent flat-rate pricing",
      "clear scope with nothing added on the day",
    ],
    [
      "Real-time tracking",
      "follow your crew from your phone, every step of the way",
    ],
    [
      "Dedicated coordinator",
      "a single point of contact from booking through the final placement",
    ],
    [
      "Fully insured",
      "WSIB coverage, $5M General Liability, and comprehensive cargo insurance",
    ],
  ];
  return `
    <table cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:28px 0 0;border-top:1px solid ${SHELL_BORDER};">
      <tr>
        <td style="padding-top:22px;">
          <div style="${SHELL_EYEBROW}margin-bottom:12px;">The Yugo difference</div>
          <table cellpadding="0" cellspacing="0" border="0" width="100%">
            ${items
              .map(
                ([strong, rest]) => `
              <tr>
                <td style="padding:6px 0;font-size:10px;color:${EMAIL_WINE};vertical-align:top;width:18px;line-height:1.6;">-</td>
                <td style="padding:6px 0;font-size:12px;color:${SHELL_TX2};line-height:1.6;"><strong style="color:${SHELL_TX};font-weight:600;">${strong}</strong> - ${rest}</td>
              </tr>
            `,
              )
              .join("")}
          </table>
        </td>
      </tr>
    </table>
  `;
}

function questionsFooter(
  _coordinatorName?: string | null,
  _coordinatorPhone?: string | null,
): string {
  // Operator directive: no coordinator name anywhere in the quote email.
  // "Your coordinator Jon is available at ..." was frequently pulling
  // the email local-part ("Jon") when platform_users.name was unset,
  // introducing a stranger to the client. Support address only.
  const support = getClientSupportEmail();
  const supportLink = `<a href="mailto:${encodeURIComponent(support)}" style="color:${EMAIL_FOREST} !important;-webkit-text-fill-color:${EMAIL_FOREST};text-decoration:underline;font-weight:600;">${escapeHtmlEmail(support)}</a>`;
  const contact = `Email us at ${supportLink} and we will get back to you within a few hours.`;
  return `
    <table cellpadding="0" cellspacing="0" border="0" width="100%" style="margin-top:24px;border-top:1px solid ${SHELL_BORDER};">
      <tr>
        <td style="padding-top:18px;">
          <p style="font-size:12px;color:${SHELL_TX2};line-height:1.7;margin:0;"><strong style="color:${SHELL_TX};font-weight:600;">We are here to help.</strong> ${contact}</p>
        </td>
      </tr>
    </table>
  `;
}

function detailRow(label: string, valueHtml: string, last = false): string {
  const border = last ? "" : `border-bottom:1px solid ${SHELL_BORDER};`;
  return `
    <tr>
      <td style="padding:0;${border}">
        <table width="100%" cellpadding="0" cellspacing="0" border="0" role="presentation" style="border-collapse:collapse;width:100%;">
          <tr>
            <td style="color:${SHELL_TX3};padding:7px 0;font-size:11px;vertical-align:top;line-height:1.5;width:38%;text-transform:uppercase;letter-spacing:0.07em;">${label}</td>
            <td style="color:${SHELL_TX};font-weight:600;padding:7px 0;text-align:right;font-size:12px;line-height:1.5;vertical-align:top;">${valueHtml}</td>
          </tr>
        </table>
      </td>
    </tr>`;
}

/** Move details as a plain table — no card/div wrapper, details just lay on the page */
function detailsPlain(rows: [string, string][]): string {
  if (rows.length === 0) return "";
  return `
    <div style="${SHELL_EYEBROW}margin-bottom:10px;">Move details</div>
    <table cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;border-top:1px solid ${SHELL_BORDER};margin-bottom:28px;">
      ${rows.map(([l, v], i) => detailRow(l, v, i === rows.length - 1)).join("")}
    </table>
  `;
}

function tierCards(
  tiers: Record<string, QuoteTier>,
  quoteUrl: string,
  recommendedTier?: string | null,
): string {
  const order = ["essential", "signature", "estate"];
  const rec = recommendedTier || "signature";

  const tierCellClass: Record<string, string> = {
    essential: "yugo-tier-es",
    signature: "yugo-tier-sig",
    estate: "yugo-tier-est",
  };

  const badgeLabels: Record<string, Record<string, string>> = {
    essential: {
      essential: "",
      signature: "Upgrade available",
      estate: "Premium option",
    },
    signature: {
      essential: "",
      signature: "RECOMMENDED",
      estate: "For the ultimate experience",
    },
    estate: { essential: "", signature: "", estate: "RECOMMENDED FOR YOU" },
  };

  const titleBase = `font-family:${EMAIL_SANS_STACK};font-size:12px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;margin-bottom:10px;`;

  return order
    .filter((k) => tiers[k])
    .map((key) => {
      const t = tiers[key];
      const label = EMAIL_TIER_LABELS[key] ?? t.label ?? key;
      const isRec = key === rec;
      const badgeText = badgeLabels[rec]?.[key] ?? "";
      const padVal = isRec ? "24px 22px" : "16px 18px";
      const priceSz = isRec ? "34px" : "22px";
      const cellClass = tierCellClass[key] ?? "yugo-tier-es";

      let cardBg = EMAIL_TIER_ESSENTIAL_BG;
      let borderStyle = "";
      let titleColor = EMAIL_FOREST;
      let priceColor = EMAIL_TIER_INK;
      let priceFill = EMAIL_TIER_INK;
      let bulletColor = EMAIL_FOREST;
      let lineColor = EMAIL_TIER_BODY_TEXT;
      let badgeRecBg = EMAIL_FOREST;
      let badgeRecFg = "#FFFFFF";
      let badgeMutedBg = "rgba(44,62,45,0.08)";
      let badgeMutedFg = SHELL_TX3;

      if (key === "signature") {
        cardBg = EMAIL_TIER_SIGNATURE_BG;
        borderStyle = isRec
          ? `2px solid ${EMAIL_WINE}`
          : `1px solid ${EMAIL_TIER_SIGNATURE_BORDER_MUTED}`;
        titleColor = EMAIL_WINE;
        priceColor = EMAIL_WINE;
        priceFill = EMAIL_WINE;
        bulletColor = EMAIL_WINE;
        lineColor = EMAIL_TIER_BODY_TEXT;
        badgeRecBg = EMAIL_WINE;
        badgeRecFg = "#FFFFFF";
        badgeMutedBg = "rgba(92,26,51,0.08)";
        badgeMutedFg = EMAIL_WINE;
      } else if (key === "estate") {
        cardBg = EMAIL_TIER_ESTATE_BG;
        borderStyle = isRec
          ? `2px solid ${EMAIL_TIER_ESTATE_ACCENT}`
          : `1px solid rgba(232,196,208,0.35)`;
        titleColor = EMAIL_TIER_ESTATE_ACCENT;
        priceColor = EMAIL_TIER_ON_DARK;
        priceFill = EMAIL_TIER_ON_DARK;
        bulletColor = EMAIL_TIER_ESTATE_ACCENT;
        lineColor = "rgba(245,238,230,0.92)";
        badgeRecBg = EMAIL_TIER_ESTATE_ACCENT;
        badgeRecFg = PAGE_INK;
        badgeMutedBg = "rgba(255,255,255,0.12)";
        badgeMutedFg = "rgba(245,238,230,0.85)";
      } else {
        borderStyle = isRec
          ? `2px solid ${EMAIL_FOREST}`
          : `1px solid ${EMAIL_TIER_ESSENTIAL_BORDER}`;
      }

      // The badge text MUST carry `!important` + `-webkit-text-fill-color` like
      // every other text node here, or email clients (Apple Mail dark mode, and
      // the forced link color from the wrapping <a>) override the white label to
      // invisible — leaving just the wine background block. This was the bug.
      const badgeFg = isRec ? badgeRecFg : badgeMutedFg;
      const badge = badgeText
        ? `<span style="display:inline-block;padding:3px 10px;font-size:9px;font-weight:700;background-color:${isRec ? badgeRecBg : badgeMutedBg};color:${badgeFg} !important;-webkit-text-fill-color:${badgeFg};margin-left:8px;letter-spacing:0.5px;text-transform:uppercase;vertical-align:middle;">${badgeText}</span>`
        : "";

      // Recommended tier shows the full list; the others show their top items
      // so the cards aren't empty (price-only) next to the featured tier.
      const allIncludes = (t.includes || []).filter(Boolean);
      const shownIncludes = isRec ? allIncludes : allIncludes.slice(0, 5);
      const includesRows = shownIncludes
        .map(
          (item) =>
            `<tr><td style="color:${bulletColor} !important;-webkit-text-fill-color:${bulletColor};font-size:10px;padding:4px 0;vertical-align:top;width:16px;line-height:1.5;">-</td><td style="color:${lineColor} !important;-webkit-text-fill-color:${lineColor};font-size:11px;padding:4px 0;line-height:1.5;">${item}</td></tr>`,
        )
        .join("");

      // HST + total disclosure under each price. Canadian clients
      // expect to see what they actually pay at checkout — bare
      // pre-tax numbers caused operators to field "is this with HST?"
      // questions on every quote. Falls back to a tax-rate calc when
      // the tier doesn't carry tax/total directly.
      const tierTax =
        typeof (t as { tax?: number }).tax === "number"
          ? (t as { tax?: number }).tax!
          : Math.round(t.price * 0.13);
      const tierTotal =
        typeof (t as { total?: number }).total === "number"
          ? (t as { total?: number }).total!
          : t.price + tierTax;
      const hstLine = `<div style="font-family:${EMAIL_SANS_STACK};font-size:11px;font-weight:500;color:${lineColor} !important;-webkit-text-fill-color:${lineColor};margin-top:4px;margin-bottom:${isRec ? "14px" : "2px"};opacity:0.85;">+ ${formatCurrency(tierTax)} HST · Total ${formatCurrency(tierTotal)}</div>`;

      const cardContent = `
        <table cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:${cardBg};border:${borderStyle};margin-bottom:12px;">
          <tr>
            <td class="${cellClass}" style="padding:${padVal};background-color:${cardBg};">
              <div style="${titleBase}color:${titleColor} !important;-webkit-text-fill-color:${titleColor};">${label}${badge}</div>
              <div style="font-family:${HERO_FONT};font-size:${priceSz};font-weight:400;color:${priceColor} !important;-webkit-text-fill-color:${priceFill};line-height:1;margin-bottom:4px;">${formatCurrency(t.price)}</div>
              ${hstLine}
              ${includesRows ? `<table cellpadding="0" cellspacing="0" border="0" width="100%" style="margin-top:4px;">${includesRows}</table>` : ""}
            </td>
          </tr>
        </table>
      `;

      return `<a href="${quoteUrl}" style="display:block;text-decoration:none;color:inherit;">${cardContent}</a>`;
    })
    .join("");
}

function estateRecommendationNote(
  recommendedTier: string | null | undefined,
): string {
  if (recommendedTier !== "estate") return "";
  return `
    <table cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 20px;">
      <tr>
        <td class="yugo-tier-est" style="background-color:${EMAIL_TIER_ESTATE_BG};border-top:2px solid ${EMAIL_TIER_ESTATE_ACCENT};padding:12px 16px;">
          <span style="font-size:12px;color:rgba(245,238,230,0.9) !important;-webkit-text-fill-color:rgba(245,238,230,0.9);line-height:1.6;">Based on your home and belongings, we recommend our <strong style="color:${EMAIL_TIER_ON_DARK} !important;-webkit-text-fill-color:${EMAIL_TIER_ON_DARK};">Estate</strong> package for complete peace of mind.</span>
        </td>
      </tr>
    </table>
  `;
}

function priceCard(label: string, price: number, note: string): string {
  // Wine panel rendered on dark — every text node needs !important +
  // -webkit-text-fill-color so Gmail/Apple Mail dark-mode injectors don't
  // force forest ink on top of the wine background (the original bug:
  // $540.00 disappearing into wine). The yugo-on-wine class lets the
  // dark-lock stylesheet enforce this for every descendant globally.
  const labelStyle = `font-family:${EMAIL_SANS_STACK};font-size:12px;font-weight:700;color:#F5EEE6 !important;-webkit-text-fill-color:#F5EEE6;mso-color-alt:#F5EEE6;letter-spacing:0.04em;text-transform:uppercase;margin-bottom:10px;`;
  const priceStyle = `font-family:${HERO_FONT};font-size:36px;font-weight:400;color:#F5EEE6 !important;-webkit-text-fill-color:#F5EEE6;mso-color-alt:#F5EEE6;line-height:1;letter-spacing:0;`;
  const noteStyle = `font-size:11px;color:#E8DFD3 !important;-webkit-text-fill-color:#E8DFD3;mso-color-alt:#E8DFD3;margin-top:8px;letter-spacing:0.04em;text-transform:uppercase;`;
  return `
    <table cellpadding="0" cellspacing="0" border="0" width="100%" style="margin-bottom:28px;">
      <tr>
        <td align="center" class="yugo-on-wine" style="background-color:${CARD};border:1px solid ${ACCENT_ROSE_MUTED}55;padding:24px 22px;">
          <div style="${labelStyle}">${label}</div>
          <div style="${priceStyle}">${formatCurrency(price)}</div>
          <div style="${noteStyle}">${note}</div>
        </td>
      </tr>
    </table>
  `;
}

function coordinatorBlock(_name?: string | null, _phone?: string | null): string {
  // Operator directive: the standalone "Your coordinator · <name> · <phone>"
  // section is removed from every quote email. The name was routinely
  // rendering as the email local-part ("Jon") on quotes where
  // platform_users.name was unset, which read like a stranger reaching out
  // — worse than no name at all. Signature and every downstream contact
  // point carry the support address; the coordinator introduces themselves
  // by name in their own outbound follow-up when appropriate.
  //
  // Function kept as a no-op so the ~6 template call sites do not need to
  // change. The prop stays on QuoteTemplateData for backwards compat and
  // in case a future opt-in coordinator block returns.
  return "";
}

const HERO_FONT = "'Instrument Serif', Georgia, 'Times New Roman', serif";

function heading(text: string): string {
  return `<h1 style="font-family:${HERO_FONT};font-size:30px;font-weight:400;margin:0 0 14px;color:${SHELL_TX};line-height:1.25;letter-spacing:0;">${text}</h1>`;
}

function subHeading(text: string): string {
  return `<div style="${SHELL_EYEBROW}margin:0 0 12px;">${text}</div>`;
}

function bodyText(text: string): string {
  return `<p style="font-size:13px;color:${SHELL_TX2};line-height:1.75;margin:0 0 28px;">${text}</p>`;
}

/**
 * Address rows with access immediately after each stop. Falls back to a lone
 * "Access" row when access exists but the corresponding address is missing.
 */
function addressRowsWithAccess(
  fromLabel: string,
  fromAddress: string | undefined,
  fromAccess: string | null | undefined,
  toLabel: string,
  toAddress: string | undefined,
  toAccess: string | null | undefined,
): [string, string][] {
  const rows: [string, string][] = [];
  const fa = formatAccessForDisplay(fromAccess);
  const ta = formatAccessForDisplay(toAccess);

  if (fromAddress) {
    rows.push([fromLabel, emailMapLinkHtml(fromAddress)]);
    if (fa) rows.push(["Access", fa]);
  } else if (fa) {
    rows.push(["Access", fa]);
  }

  if (toAddress) {
    rows.push([toLabel, emailMapLinkHtml(toAddress)]);
    if (ta) rows.push(["Access", ta]);
  } else if (ta) {
    rows.push(["Access", ta]);
  }

  return rows;
}

/* ─── Templates ─── */

/* Residential (3-tier) */
function residentialTemplate(d: QuoteTemplateData): string {
  const rows: [string, string][] = [];
  if (d.quoteId) rows.push(["Quote", d.quoteId]);
  if (d.moveSize) rows.push(["Move Size", formatMoveSize(d.moveSize)]);
  const pickups = Array.isArray(d.pickupLocations)
    ? d.pickupLocations.filter((p) => p.address?.trim())
    : [];
  const dropoffs = Array.isArray(d.dropoffLocations)
    ? d.dropoffLocations.filter((p) => p.address?.trim())
    : [];
  if (pickups.length > 1 || dropoffs.length > 1) {
    pickups.forEach((p, i) => {
      const label = pickups.length > 1 ? `Pickup ${i + 1}` : "From";
      rows.push([label, emailMapLinkHtml(p.address)]);
      const pa = formatAccessForDisplay(p.access ?? null);
      if (pa) rows.push(["Access", pa]);
    });
    dropoffs.forEach((p, i) => {
      const label = dropoffs.length > 1 ? `Destination ${i + 1}` : "To";
      rows.push([label, emailMapLinkHtml(p.address)]);
      const pa = formatAccessForDisplay(p.access ?? null);
      if (pa) rows.push(["Access", pa]);
    });
  } else {
    rows.push(
      ...addressRowsWithAccess(
        "From",
        d.fromAddress,
        d.fromAccess,
        "To",
        d.toAddress,
        d.toAccess,
      ),
    );
  }
  rows.push(["Date", dateDisplay(d.moveDate)]);
  if (d.arrivalWindow?.trim()) rows.push(["Arrival Window", d.arrivalWindow.trim()]);
  if (d.distance) rows.push(["Distance", d.distance]);
  if (d.estCrewSize != null && d.estCrewSize > 0)
    rows.push(["Crew", `${d.estCrewSize} professional movers`]);
  // Est. duration deliberately omitted from every client email.
  // Operator decision — duration is an admin planning value used to
  // estimate labour cost and crew scheduling, not a client promise.
  // Telling the client "~7 hours" anchors them to a number we may
  // miss on a particularly heavy day (and clients quote it back when
  // they ask for refunds). Crew + Truck stay because the client can
  // see those at arrival and they're operationally relevant.
  void d.estHours;
  if (d.truckSize) rows.push(["Truck", formatTruckSize(d.truckSize)]);

  // Hero + body copy keyed to the operator's presentation choice.
  // Estate-featured / estate-only carry an Estate-confident voice;
  // comparison uses the original "three options to choose from" copy.
  const mode = d.presentationMode ?? "comparison";
  const estateConfident =
    d.recommendedTier === "estate" &&
    (mode === "estate_featured" || mode === "estate_only");

  const heroSub = estateConfident
    ? "Your Estate Move Plan"
    : "Your Moving Quote";
  const heroGreeting = `Hi${d.clientName ? ` ${d.clientName}` : ""}${
    estateConfident ? ", your Estate move plan is ready" : ""
  }`;
  const heroBody = estateConfident
    ? "Your coordinator has prepared the Estate package for this move: fully managed, white-glove, with a dedicated coordinator from booking through final placement. Other packages are listed below for reference."
    : "We have prepared three flat-rate service options tailored to your move. Every package includes professional movers, a dedicated truck, and full protection. Choose the level of care that suits you best.";

  // For Estate-featured / Estate-only: recommendation note goes ABOVE
  // the tier card(s) so the client reads "why Estate" before they see
  // the price. For comparison: the note stays below as a soft nudge
  // after the lineup.
  const recommendationAbove = estateConfident
    ? estateRecommendationNote(d.recommendedTier)
    : "";
  const recommendationBelow = estateConfident
    ? ""
    : estateRecommendationNote(d.recommendedTier);

  // estate_only: render Estate card alone. estate_featured + comparison
  // both render all three cards; the styling already up-weights the
  // recommended tier (bullets shown, larger price, badge).
  const tierBlock = d.tiers
    ? mode === "estate_only" && d.tiers.estate
      ? tierCards({ estate: d.tiers.estate }, d.quoteUrl, "estate")
      : tierCards(d.tiers, d.quoteUrl, d.recommendedTier)
    : "";

  return quoteEmailLayout(`
    ${subHeading(heroSub)}
    ${heading(heroGreeting)}
    ${bodyText(heroBody)}
    ${expiryNote(d.expiresAt)}
    ${detailsPlain(rows)}
    ${recommendationAbove}
    ${tierBlock}
    ${recommendationBelow}
    ${coordinatorBlock(d.coordinatorName, d.coordinatorPhone)}
    ${ctaButton(d.quoteUrl, "View Full Quote & Book")}
    ${whyYugoBlock()}
    ${questionsFooter(d.coordinatorName, d.coordinatorPhone)}
  `);
}

/* Long Distance */
function longDistanceTemplate(d: QuoteTemplateData): string {
  const rows: [string, string][] = [];
  const pickups = Array.isArray(d.pickupLocations)
    ? d.pickupLocations.filter((p) => p.address?.trim())
    : [];
  const dropoffs = Array.isArray(d.dropoffLocations)
    ? d.dropoffLocations.filter((p) => p.address?.trim())
    : [];
  if (pickups.length > 1 || dropoffs.length > 1) {
    pickups.forEach((p, i) => {
      const label = pickups.length > 1 ? `Pickup ${i + 1}` : "Origin";
      rows.push([label, emailMapLinkHtml(p.address)]);
      const pa = formatAccessForDisplay(p.access ?? null);
      if (pa) rows.push(["Access", pa]);
    });
    dropoffs.forEach((p, i) => {
      const label =
        dropoffs.length > 1 ? `Destination ${i + 1}` : "Destination";
      rows.push([label, emailMapLinkHtml(p.address)]);
      const pa = formatAccessForDisplay(p.access ?? null);
      if (pa) rows.push(["Access", pa]);
    });
  } else {
    rows.push(
      ...addressRowsWithAccess(
        "Origin",
        d.fromAddress,
        d.fromAccess,
        "Destination",
        d.toAddress,
        d.toAccess,
      ),
    );
  }
  if (d.distance) rows.push(["Distance", d.distance]);
  if (d.moveSize) rows.push(["Move Size", formatMoveSize(d.moveSize)]);
  rows.push(["Date", dateDisplay(d.moveDate)]);
  if (d.arrivalWindow?.trim()) rows.push(["Arrival Window", d.arrivalWindow.trim()]);
  if (d.estCrewSize != null && d.estCrewSize > 0)
    rows.push(["Crew", `${d.estCrewSize} professional movers`]);
  // Est. duration deliberately omitted from every client email.
  // Operator decision — duration is an admin planning value used to
  // estimate labour cost and crew scheduling, not a client promise.
  // Telling the client "~7 hours" anchors them to a number we may
  // miss on a particularly heavy day (and clients quote it back when
  // they ask for refunds). Crew + Truck stay because the client can
  // see those at arrival and they're operationally relevant.
  void d.estHours;
  if (d.truckSize) rows.push(["Truck", formatTruckSize(d.truckSize)]);

  // Long-distance suppresses the Essential tier (liability on the lightest crew
  // over a multi-hundred-km haul). Defensively strip it (and its legacy aliases)
  // so a stored tiers object that still carries Essential can never surface it on
  // the client email. Signature is the long-distance floor.
  const ldTiers = d.tiers
    ? (Object.fromEntries(
        Object.entries(d.tiers).filter(
          ([k]) => k !== "essential" && k !== "curated" && k !== "essentials",
        ),
      ) as Record<string, QuoteTier>)
    : undefined;
  const hasLdTiers = !!ldTiers && Object.keys(ldTiers).length > 0;

  // Flat-rate card only for a genuine single-price long-distance quote
  // (custom_price). Never fall back to a tier price here — that used to pull the
  // suppressed Essential price into the headline.
  const price = d.customPrice ?? undefined;

  const introCopy = hasLdTiers
    ? "Your long distance quote is ready, with your route and inventory priced end to end. Everything is included, with nothing left to chance on moving day."
    : "Your long distance quote is ready. We have prepared a single flat rate based on your route and inventory. Everything is included, with nothing left to chance on moving day.";

  return quoteEmailLayout(`
    ${subHeading("Long Distance Quote")}
    ${heading(`Hi${d.clientName ? ` ${d.clientName}` : ""}`)}
    ${bodyText(introCopy)}
    ${expiryNote(d.expiresAt)}
    ${detailsPlain(rows)}
    ${price ? priceCard("Flat Rate", price, "+ HST &middot; No hidden fees") : ""}
    ${hasLdTiers ? tierCards(ldTiers!, d.quoteUrl, d.recommendedTier === "essential" ? "signature" : d.recommendedTier) : ""}
    ${coordinatorBlock(d.coordinatorName, d.coordinatorPhone)}
    ${ctaButton(d.quoteUrl, "View Full Quote & Book")}
    ${whyYugoBlock()}
    ${questionsFooter(d.coordinatorName, d.coordinatorPhone)}
  `);
}

/* Office Move */
function officeTemplate(d: QuoteTemplateData): string {
  const rows: [string, string][] = [];
  if (d.companyName) rows.push(["Company", d.companyName]);
  rows.push(
    ...addressRowsWithAccess(
      "Current Office",
      d.fromAddress,
      d.fromAccess,
      "New Office",
      d.toAddress,
      d.toAccess,
    ),
  );
  // Target date: render a range for multi-day moves (Jul 11 – Jul 12)
  // instead of just the start date. Operator caught on YG-30348 where
  // a 2-day office move emailed as a single 'Saturday, July 11'.
  // Driven by officeDayCount derived from factors.office_per_tier_days
  // for the recommended tier, passed through the send route.
  rows.push(["Target Date", officeMoveDateDisplay(d.moveDate, d.officeDayCount)]);

  // Headline price: prefer the recommended tier's price from the
  // tiers map (so a per-tier override is reflected) over the stale
  // top-level custom_price column. Without this the email showed
  // $9,600 (pre-override engine price) even though the client quote
  // page and DB row had $10,800. Operator caught on YG-30348.
  const recTier = (d.recommendedTier ?? "priority").toLowerCase();
  const tierPrice =
    d.tiers && typeof d.tiers[recTier]?.price === "number"
      ? d.tiers[recTier]!.price
      : undefined;
  const price = tierPrice ?? d.customPrice;

  return quoteEmailLayout(`
    ${subHeading("Relocation Proposal")}
    ${heading(`Hi${d.clientName ? ` ${d.clientName}` : ""}`)}
    ${bodyText("Thank you for considering Yugo for your office relocation. We have prepared a tailored proposal that covers every detail, from project coordination to careful equipment handling.")}
    ${expiryNote(d.expiresAt)}
    ${detailsPlain(rows)}
    ${price ? priceCard("Project Estimate", price, "+ HST &middot; Details in your quote") : ""}
    ${coordinatorBlock(d.coordinatorName, d.coordinatorPhone)}
    ${ctaButton(d.quoteUrl, "View Full Proposal")}
    ${questionsFooter(d.coordinatorName, d.coordinatorPhone)}
  `);
}

/* Single Item */
function singleItemTemplate(d: QuoteTemplateData): string {
  const rows: [string, string][] = [];
  if (d.itemDescription) rows.push(["Item", d.itemDescription]);
  // Category was previously rendered here using the raw DB slug
  // (e.g. "small_light"). That leaks an internal taxonomy into a
  // client email. The item description above already conveys what's
  // being moved; weight/category nuances surface in the quote page
  // itself, not in the email summary.
  const pickupsSi = Array.isArray(d.pickupLocations)
    ? d.pickupLocations.filter((p) => p.address?.trim())
    : [];
  const dropoffsSi = Array.isArray(d.dropoffLocations)
    ? d.dropoffLocations.filter((p) => p.address?.trim())
    : [];
  if (pickupsSi.length > 1 || dropoffsSi.length > 1) {
    pickupsSi.forEach((p, i) => {
      const label = pickupsSi.length > 1 ? `Pickup ${i + 1}` : "Pickup";
      rows.push([label, emailMapLinkHtml(p.address)]);
      const pa = formatAccessForDisplay(p.access ?? null);
      if (pa) rows.push(["Access", pa]);
    });
    dropoffsSi.forEach((p, i) => {
      const label = dropoffsSi.length > 1 ? `Delivery ${i + 1}` : "Delivery";
      rows.push([label, emailMapLinkHtml(p.address)]);
      const pa = formatAccessForDisplay(p.access ?? null);
      if (pa) rows.push(["Access", pa]);
    });
  } else {
    rows.push(
      ...addressRowsWithAccess(
        "Pickup",
        d.fromAddress,
        d.fromAccess,
        "Delivery",
        d.toAddress,
        d.toAccess,
      ),
    );
  }
  rows.push(["Delivery Date", dateDisplay(d.moveDate)]);
  if (d.estCrewSize != null && d.estCrewSize > 0)
    rows.push(["Crew", quoteEmailCrewLine(d.estCrewSize, "single_item")]);
  // Est. duration deliberately omitted from every client email.
  // Operator decision — duration is an admin planning value used to
  // estimate labour cost and crew scheduling, not a client promise.
  // Telling the client "~7 hours" anchors them to a number we may
  // miss on a particularly heavy day (and clients quote it back when
  // they ask for refunds). Crew + Truck stay because the client can
  // see those at arrival and they're operationally relevant.
  void d.estHours;

  const price =
    d.customPrice ??
    d.tiers?.essential?.price ??
    d.tiers?.curated?.price ??
    d.tiers?.essentials?.price;

  return quoteEmailLayout(`
    ${subHeading("Your Delivery Quote")}
    ${heading(`Hi${d.clientName ? ` ${d.clientName}` : ""}`)}
    ${bodyText("Your delivery quote is ready. We will handle your item with the same care and attention we bring to every job, from pickup through final placement.")}
    ${expiryNote(d.expiresAt)}
    ${detailsPlain(rows)}
    ${price ? priceCard("Flat Price", price, "+ HST &middot; All-inclusive") : ""}
    ${coordinatorBlock(d.coordinatorName, d.coordinatorPhone)}
    ${ctaButton(d.quoteUrl, "View Quote & Book")}
    ${questionsFooter(d.coordinatorName, d.coordinatorPhone)}
  `);
}

/* White Glove */
function whiteGloveTemplate(d: QuoteTemplateData): string {
  const rows: [string, string][] = [];
  if (d.itemDescription) rows.push(["Item", d.itemDescription]);
  const pickupsWg = Array.isArray(d.pickupLocations)
    ? d.pickupLocations.filter((p) => p.address?.trim())
    : [];
  const dropoffsWg = Array.isArray(d.dropoffLocations)
    ? d.dropoffLocations.filter((p) => p.address?.trim())
    : [];
  if (pickupsWg.length > 1 || dropoffsWg.length > 1) {
    pickupsWg.forEach((p, i) => {
      const label = pickupsWg.length > 1 ? `Pickup ${i + 1}` : "Pickup";
      rows.push([label, emailMapLinkHtml(p.address)]);
      const pa = formatAccessForDisplay(p.access ?? null);
      if (pa) rows.push(["Access", pa]);
    });
    dropoffsWg.forEach((p, i) => {
      const label = dropoffsWg.length > 1 ? `Delivery ${i + 1}` : "Delivery";
      rows.push([label, emailMapLinkHtml(p.address)]);
      const pa = formatAccessForDisplay(p.access ?? null);
      if (pa) rows.push(["Access", pa]);
    });
  } else {
    rows.push(
      ...addressRowsWithAccess(
        "Pickup",
        d.fromAddress,
        d.fromAccess,
        "Delivery",
        d.toAddress,
        d.toAccess,
      ),
    );
  }
  rows.push(["Delivery Date", dateDisplay(d.moveDate)]);
  if (d.estCrewSize != null && d.estCrewSize > 0)
    rows.push(["Crew", quoteEmailCrewLine(d.estCrewSize, "white_glove")]);
  // Est. duration deliberately omitted from every client email.
  // Operator decision — duration is an admin planning value used to
  // estimate labour cost and crew scheduling, not a client promise.
  // Telling the client "~7 hours" anchors them to a number we may
  // miss on a particularly heavy day (and clients quote it back when
  // they ask for refunds). Crew + Truck stay because the client can
  // see those at arrival and they're operationally relevant.
  void d.estHours;

  const price =
    d.customPrice ??
    d.tiers?.essential?.price ??
    d.tiers?.curated?.price ??
    d.tiers?.essentials?.price;

  return quoteEmailLayout(`
    ${subHeading("White Glove Service Quote")}
    ${heading(`Hi${d.clientName ? ` ${d.clientName}` : ""}`)}
    ${bodyText("Your white glove quote is ready. From custom crating to climate-controlled handling, every detail has been considered. Your most valued possessions deserve nothing less.")}
    ${expiryNote(d.expiresAt)}
    ${detailsPlain(rows)}
    ${price ? priceCard("Premium Service Rate", price, "+ HST &middot; ENHANCED INSURANCE INCLUDED") : ""}
    ${coordinatorBlock(d.coordinatorName, d.coordinatorPhone)}
    ${ctaButton(d.quoteUrl, "View Quote & Book")}
    ${questionsFooter(d.coordinatorName, d.coordinatorPhone)}
  `);
}

/* Specialty */
function specialtyTemplate(d: QuoteTemplateData): string {
  const rows: [string, string][] = [];
  if (d.projectType) rows.push(["Project Type", d.projectType]);
  rows.push(
    ...addressRowsWithAccess(
      "From",
      d.fromAddress,
      d.fromAccess,
      "To",
      d.toAddress,
      d.toAccess,
    ),
  );
  rows.push(["Target Date", dateDisplay(d.moveDate)]);
  if (d.estCrewSize != null && d.estCrewSize > 0)
    rows.push(["Crew", `${d.estCrewSize} professional movers`]);
  // Est. duration deliberately omitted from every client email.
  // Operator decision — duration is an admin planning value used to
  // estimate labour cost and crew scheduling, not a client promise.
  // Telling the client "~7 hours" anchors them to a number we may
  // miss on a particularly heavy day (and clients quote it back when
  // they ask for refunds). Crew + Truck stay because the client can
  // see those at arrival and they're operationally relevant.
  void d.estHours;

  const price = d.customPrice;

  return quoteEmailLayout(`
    ${subHeading("Specialty Service Proposal")}
    ${heading(`Hi${d.clientName ? ` ${d.clientName}` : ""}`)}
    ${bodyText("Thank you for entrusting us with your specialty project. We have prepared a custom proposal with all the specialized equipment and care your project requires.")}
    ${expiryNote(d.expiresAt)}
    ${detailsPlain(rows)}
    ${price ? priceCard("Custom Quote", price, "+ HST &middot; Includes all specialized equipment") : ""}
    ${coordinatorBlock(d.coordinatorName, d.coordinatorPhone)}
    ${ctaButton(d.quoteUrl, "View Full Proposal")}
    ${questionsFooter(d.coordinatorName, d.coordinatorPhone)}
  `);
}

/* Event */
function eventTemplate(d: QuoteTemplateData): string {
  const intro = d.eventName
    ? `Your event logistics quote for <strong style="color:${EMAIL_WINE}">${d.eventName}</strong> is ready. We handle delivery, setup, and return, with the same crew each day so every detail is seamless.`
    : "Your event logistics quote is ready. We handle delivery, setup, and return, with the same crew each day so every detail is taken care of.";

  const total = d.customPrice ?? 0;
  const tax = Math.round(total * 0.13);
  const grand = total + tax;
  // When the stored deposit is within $2 of the grand total (off-by-one from
  // upstream rounding), snap to exactly the grand total so the email reads
  // "Pay in full" instead of misleadingly showing a $1 lower "Deposit to
  // confirm". Anything more than $2 below grand is treated as a real partial
  // deposit (e.g. early-bird booking outside the 4-day window).
  const rawDeposit =
    d.eventDeposit != null && d.eventDeposit > 0
      ? d.eventDeposit
      : Math.round(total * 0.3); // 30% fallback (real value is the stored eventDeposit)
  const deposit = rawDeposit >= grand - 2 ? grand : rawDeposit;

  const legs = d.eventLegBlocks;
  const evLegRule = `1px solid ${SHELL_BORDER}`;
  const evLegLbl = `padding:12px 14px 12px 0;font-size:11px;font-weight:700;color:${SHELL_TX2};text-transform:uppercase;letter-spacing:0.07em;width:38%;vertical-align:top;line-height:1.45;font-family:${EMAIL_SANS_STACK}`;
  const evLegVal = `padding:12px 0;font-size:13px;font-weight:600;color:${SHELL_TX};vertical-align:top;line-height:1.5;text-align:right;font-family:${EMAIL_SANS_STACK}`;
  const evMoneyLbl = `padding:11px 14px 11px 0;font-size:11px;font-weight:700;color:${SHELL_TX};text-transform:uppercase;letter-spacing:0.06em;width:38%;vertical-align:top`;
  const evMoneyVal = `padding:11px 0;font-size:14px;font-weight:600;color:${SHELL_TX};vertical-align:top;text-align:right`;
  const legsHtml =
    legs && legs.length > 0
      ? legs
          .map(
            (leg) => `
    <div style="margin-bottom:36px;padding-bottom:4px;border-bottom:1px solid ${SHELL_BORDER};text-align:left">
      <div style="${SHELL_EYEBROW}margin-bottom:16px;">${escapeHtmlEmail(leg.label)}</div>
      <table width="100%" cellpadding="0" cellspacing="0" border="0" role="presentation" style="border-collapse:collapse;margin:0 0 20px;border:1px solid ${SHELL_BORDER};">
        ${emailNestedKvRow({
          borderTop: "none",
          labelStyle: evLegLbl,
          valueStyle: evLegVal,
          label: "DELIVERY",
          valueHtml: escapeHtmlEmail(leg.deliveryDay),
        })}
        ${emailNestedKvRow({
          borderTop: evLegRule,
          labelStyle: evLegLbl,
          valueStyle: evLegVal,
          label: "RETURN",
          valueHtml: escapeHtmlEmail(leg.returnDay),
        })}
        ${emailNestedKvRow({
          borderTop: evLegRule,
          labelStyle: evLegLbl,
          valueStyle: evLegVal,
          label: "ORIGIN",
          valueHtml: escapeHtmlEmail(leg.origin),
        })}
        ${emailNestedKvRow({
          borderTop: evLegRule,
          labelStyle: evLegLbl,
          valueStyle: evLegVal,
          label: "VENUE",
          valueHtml: escapeHtmlEmail(leg.venue),
        })}
        ${emailNestedKvRow({
          borderTop: evLegRule,
          labelStyle: evLegLbl,
          valueStyle: evLegVal,
          label: "CREW",
          valueHtml: escapeHtmlEmail(leg.crewLine),
        })}
      </table>
    </div>`,
          )
          .join("")
      : "";

  const setupLine =
    d.eventSetupFee && d.eventSetupFee > 0
      ? `<div style="font-size:12px;color:${SHELL_TX2};margin:12px 0;text-align:left"><strong style="color:${SHELL_TX}">SETUP:</strong> ${formatCurrencyEmail(d.eventSetupFee)}</div>`
      : "";

  return quoteEmailLayout(`
    ${subHeading("Event Logistics Quote")}
    ${heading(`Hi${d.clientName ? ` ${d.clientName}` : ""}`)}
    ${bodyText(intro)}
    ${expiryNote(d.expiresAt)}
    <div style="text-align:left;margin-bottom:20px">
      ${legsHtml}
      ${setupLine}
      <div style="border-top:1px solid ${SHELL_BORDER};padding-top:14px;margin-top:8px;font-size:12px;color:${SHELL_TX2};line-height:1.9">
        <div><strong style="color:${SHELL_TX}">Total:</strong> ${formatCurrencyEmail(total)}</div>
        <div>HST (13%): ${formatCurrencyEmail(tax)}</div>
        <div><strong style="color:${SHELL_TX}">Grand Total:</strong> ${formatCurrencyEmail(grand)}</div>
        <div style="margin-top:6px">${deposit >= grand ? "Full payment at booking" : "Deposit to confirm"}: <strong style="color:${EMAIL_WINE}">${formatCurrencyEmail(deposit)}</strong></div>
      </div>
    </div>
    ${coordinatorBlock(d.coordinatorName, d.coordinatorPhone)}
    ${ctaButton(d.quoteUrl, "View Quote & Confirm Event")}
    ${questionsFooter(d.coordinatorName, d.coordinatorPhone)}
  `);
}

/* Labour Only */
function labourOnlyTemplate(d: QuoteTemplateData): string {
  const rows: [string, string][] = [];
  if (d.labourDescription) rows.push(["Work", d.labourDescription]);
  if (d.fromAddress) {
    rows.push(["Location", emailMapLinkHtml(d.fromAddress)]);
    const locAccess = formatAccessForDisplay(d.fromAccess);
    if (locAccess) rows.push(["Access", locAccess]);
  }
  rows.push(["Date", dateDisplay(d.moveDate)]);
  if (d.arrivalWindow?.trim()) rows.push(["Arrival Window", d.arrivalWindow.trim()]);
  if (d.labourCrewSize != null) {
    rows.push(["Crew", `${d.labourCrewSize}-person crew`]);
  }
  if (d.labourVisits != null && d.labourVisits >= 2)
    rows.push(["Visits", "2 visits scheduled"]);

  const total = d.customPrice ?? 0;
  const tax = Math.round(total * 0.13);
  const totalWithTax = total + tax;
  // Labour only: full payment under $550, otherwise 30% deposit (no minimum).
  const deposit = totalWithTax < 550
    ? totalWithTax
    : Math.round(totalWithTax * 0.3);
  const fullPayment = deposit >= totalWithTax;
  const depositLine = fullPayment
    ? "Full payment required at booking"
    : `Deposit to book: <strong style="color:#F5EEE6 !important;-webkit-text-fill-color:#F5EEE6;mso-color-alt:#F5EEE6;">${formatCurrencyEmail(deposit)}</strong>`;

  return quoteEmailLayout(`
    ${subHeading("Your Service Quote")}
    ${heading(`Hi${d.clientName ? ` ${d.clientName}` : ""}`)}
    ${bodyText("Your labour service quote is ready. A professional crew arrives fully equipped and ready to work. No truck required.")}
    ${expiryNote(d.expiresAt)}
    ${detailsPlain(rows)}
    <div class="yugo-on-wine" style="background:${CARD};border:1px solid ${ACCENT_ROSE_MUTED}44;border-radius:0;padding:24px;text-align:center;margin-bottom:24px">
      <div style="font-family:${EMAIL_SANS_STACK};font-size:12px;font-weight:700;color:#F5EEE6 !important;-webkit-text-fill-color:#F5EEE6;mso-color-alt:#F5EEE6;letter-spacing:0;text-transform:uppercase;margin-bottom:8px;">Labour service</div>
      <div style="font-family:${HERO_FONT};font-size:32px;font-weight:700;color:#F5EEE6 !important;-webkit-text-fill-color:#F5EEE6;mso-color-alt:#F5EEE6;letter-spacing:0;">${formatCurrencyEmail(total)}</div>
      <div style="font-size:11px;color:#E8DFD3 !important;-webkit-text-fill-color:#E8DFD3;mso-color-alt:#E8DFD3;margin-top:6px">+${formatCurrencyEmail(tax)} HST &middot; Total ${formatCurrencyEmail(totalWithTax)}</div>
      <div style="font-size:11px;color:#E8DFD3 !important;-webkit-text-fill-color:#E8DFD3;mso-color-alt:#E8DFD3;margin-top:4px">${depositLine}</div>
    </div>
    ${coordinatorBlock(d.coordinatorName, d.coordinatorPhone)}
    ${ctaButton(d.quoteUrl, "View Quote & Book")}
    ${questionsFooter(d.coordinatorName, d.coordinatorPhone)}
  `);
}

/* Bin rental */
function binRentalTemplate(d: QuoteTemplateData): string {
  const rows: [string, string][] = [];
  const includeBullets =
    d.binIncludeLines && d.binIncludeLines.length > 0
      ? `<ul style="margin:0 0 16px;padding-left:18px;color:${SHELL_TX2};font-size:12px;line-height:1.55">${d.binIncludeLines
          .map((line) => `<li style="margin-bottom:4px">${line}</li>`)
          .join("")}</ul>`
      : `<p style="margin:0 0 16px;color:${SHELL_TX2};font-size:12px;line-height:1.55">Reusable plastic bins, wardrobe boxes on move day, zip ties (1 per bin).</p>`;
  if (d.binDropOffDate) {
    const addr = d.binDeliveryAddress || d.toAddress || "";
    rows.push([
      "Bin delivery",
      addr
        ? `${dateDisplay(d.binDropOffDate)} &mdash; ${emailMapLinkHtml(addr)}`
        : escapeHtmlEmail(dateDisplay(d.binDropOffDate)),
    ]);
  }
  if (d.binMoveDate) {
    rows.push(["Your move", escapeHtmlEmail(dateDisplay(d.binMoveDate))]);
  }
  if (d.binPickupDate) {
    const addr = d.binPickupAddress || d.fromAddress || d.toAddress || "";
    rows.push([
      "Bin pickup",
      addr
        ? `${dateDisplay(d.binPickupDate)} &mdash; from ${emailMapLinkHtml(addr)}`
        : escapeHtmlEmail(dateDisplay(d.binPickupDate)),
    ]);
  }

  const subtotal = d.binSubtotal ?? d.customPrice ?? 0;
  const tax = d.binTax ?? Math.round(subtotal * 0.13);
  const grand = d.binGrandTotal ?? subtotal + tax;

  const binLineLeft = `padding:5px 0;font-size:12px;color:${SHELL_TX2};vertical-align:top;line-height:1.4`;
  const binLineRight = `padding:5px 0;text-align:right;font-size:12px;color:${SHELL_TX};vertical-align:top;white-space:nowrap`;
  const binSumLeft = `padding:6px 0;font-size:11px;font-weight:700;color:${SHELL_TX};text-transform:uppercase;letter-spacing:0.06em;vertical-align:middle`;
  const binSumRight = `padding:6px 0;text-align:right;font-size:12px;color:${SHELL_TX};font-weight:600;vertical-align:middle`;
  const binTotalLeft = `padding:8px 0 0;font-size:11px;font-weight:700;color:${SHELL_TX};text-transform:uppercase;letter-spacing:0.06em;vertical-align:middle`;
  const binTotalRight = `padding:8px 0 0;text-align:right;font-size:13px;font-weight:700;color:${EMAIL_WINE};vertical-align:middle`;

  const quoteLines =
    d.binLineItems && d.binLineItems.length > 0
      ? d.binLineItems
          .map((l) =>
            emailNestedKvRow({
              borderTop: `1px solid ${SHELL_BORDER}`,
              labelStyle: binLineLeft,
              valueStyle: binLineRight,
              label: escapeHtmlEmail(l.label),
              valueHtml: formatCurrencyEmail(l.amount),
            }),
          )
          .join("")
      : "";

  const binLedgerTable = `
      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:12px;color:${SHELL_TX2};border-collapse:collapse;">
        <tr>
          <td style="padding:0;background-color:${EMAIL_PREMIUM_TABLE_HEAD};">
            <table width="100%" cellpadding="0" cellspacing="0" border="0" role="presentation" style="border-collapse:collapse;width:100%;">
              <tr>
                <td style="padding:8px 0;font-size:11px;font-weight:700;color:${SHELL_TX};text-transform:uppercase;letter-spacing:0.07em;">Description</td>
                <td align="right" style="padding:8px 0;font-size:11px;font-weight:700;color:${SHELL_TX};text-transform:uppercase;letter-spacing:0.07em;">Amount</td>
              </tr>
            </table>
          </td>
        </tr>
        ${quoteLines}
        ${emailNestedKvRow({
          borderTop: `1px solid ${SHELL_BORDER}`,
          labelStyle: binSumLeft,
          valueStyle: binSumRight,
          label: "Subtotal",
          valueHtml: formatCurrencyEmail(subtotal),
        })}
        ${emailNestedKvRow({
          borderTop: `1px solid ${SHELL_BORDER}`,
          labelStyle: binSumLeft,
          valueStyle: binSumRight,
          label: "HST (13%)",
          valueHtml: formatCurrencyEmail(tax),
        })}
        ${emailNestedKvRow({
          borderTop: `1px solid ${SHELL_BORDER}`,
          labelStyle: binTotalLeft,
          valueStyle: binTotalRight,
          label: "Total",
          valueHtml: formatCurrencyEmail(grand),
        })}
      </table>`;

  return quoteEmailLayout(`
    ${subHeading("Your Yugo Bin Rental Quote")}
    ${heading(`Hi${d.clientName ? ` ${d.clientName}` : ""}`)}
    ${bodyText("Your eco-friendly bin rental quote is ready.")}
    <p style="${SHELL_EYEBROW}margin:0 0 8px;">What&apos;s included</p>
    ${includeBullets}
    ${expiryNote(d.expiresAt)}
    <p style="${SHELL_EYEBROW}margin:0 0 8px;">Your schedule</p>
    ${detailsPlain(rows)}
    <div style="text-align:left;margin:16px 0">
      <p style="font-size:11px;font-weight:700;color:${SHELL_TX};text-transform:none;letter-spacing:0;margin:0 0 8px">Quote</p>
      ${binLedgerTable}
    </div>
    ${coordinatorBlock(d.coordinatorName, d.coordinatorPhone)}
    ${ctaButton(d.quoteUrl, "View Quote & Book")}
    <p style="font-size:11px;color:${SHELL_TX3};text-align:center;margin:0 0 16px;line-height:1.6">This quote is valid for 7 days. Full payment confirms your rental.</p>
    ${questionsFooter(d.coordinatorName, d.coordinatorPhone)}
  `);
}

/* B2B One-Off */
function b2bOneOffTemplate(d: QuoteTemplateData): string {
  const rows: [string, string][] = [];
  if (d.b2bItems) rows.push(["Items", d.b2bItems]);
  // Render every stop. B2B commercial quotes can have multiple pickups
  // (factors.b2b_stops); the old single from/to dropped extra pickups.
  const b2bPickups = Array.isArray(d.pickupLocations)
    ? d.pickupLocations.filter((p) => p.address?.trim())
    : [];
  const b2bDropoffs = Array.isArray(d.dropoffLocations)
    ? d.dropoffLocations.filter((p) => p.address?.trim())
    : [];
  if (b2bPickups.length > 1 || b2bDropoffs.length > 1) {
    b2bPickups.forEach((p, i) => {
      rows.push([b2bPickups.length > 1 ? `Pickup ${i + 1}` : "Pickup", emailMapLinkHtml(p.address)]);
      const pa = formatAccessForDisplay(p.access ?? null);
      if (pa) rows.push(["Access", pa]);
    });
    b2bDropoffs.forEach((p, i) => {
      rows.push([b2bDropoffs.length > 1 ? `Delivery ${i + 1}` : "Delivery", emailMapLinkHtml(p.address)]);
      const pa = formatAccessForDisplay(p.access ?? null);
      if (pa) rows.push(["Access", pa]);
    });
  } else {
    rows.push(
      ...addressRowsWithAccess(
        "Pickup",
        d.fromAddress,
        d.fromAccess,
        "Delivery",
        d.toAddress,
        d.toAccess,
      ),
    );
  }
  rows.push(["Delivery Date", dateDisplay(d.moveDate)]);
  if (d.b2bDeliveryWindow?.trim()) rows.push(["Delivery Window", d.b2bDeliveryWindow.trim()]);

  const total = d.customPrice ?? 0;
  const tax = Math.round(total * 0.13);
  // Just the service name for a light descriptor line (not the full verbose
  // subtitle, which crowded the header).
  const serviceHeadline = getB2BQuoteHero(
    d.b2bVerticalCode ?? undefined,
    d.b2bHandlingType ?? undefined,
  ).headline;

  // Net-30 is available only to approved partner accounts (b2b_payment_method
  // === "invoice"). Every other one-off pays in full at booking. Never show
  // "or Net 30" unconditionally \u2014 it misrepresents the terms for one-offs.
  const payInvoice = d.b2bPaymentMethod === "invoice";
  const invoiceTermsRaw = String(d.b2bInvoiceTerms ?? "").trim();
  const isNetTerm = invoiceTermsRaw === "net_15" || invoiceTermsRaw === "net_30";
  const invoiceTermsPhrase =
    invoiceTermsRaw === "net_15"
      ? "Net 15"
      : invoiceTermsRaw === "net_30"
        ? "Net 30"
        : "Due on completion";
  // Net terms read "Net 15 on your approved partner account"; a non-net invoice
  // quote (deposit + balance on completion) must not claim partner credit.
  const paymentLine = payInvoice
    ? isNetTerm
      ? `${invoiceTermsPhrase} on your approved partner account`
      : "Deposit to confirm, balance due on completion"
    : "Full payment at booking";

  // Clean header: the recipient leads in serif, the service is a light one-line
  // descriptor beneath it. Falls back to the service as the lead when no
  // business name is present.
  const business = d.b2bBusinessName?.trim();
  const headerBlock = business
    ? `<div style="${SHELL_EYEBROW}margin:0 0 6px;">Prepared for</div>
       <div style="font-family:${HERO_FONT};font-size:25px;font-weight:400;color:${EMAIL_WINE};line-height:1.12;margin:0 0 8px;">${escapeHtmlEmail(business)}</div>
       <p style="font-size:13px;color:${SHELL_TX2};margin:0 0 26px;line-height:1.5;letter-spacing:0.01em;">${escapeHtmlEmail(serviceHeadline)}</p>`
    : `${subHeading("Delivery Quote")}
       <div style="font-family:${HERO_FONT};font-size:22px;font-weight:400;color:${EMAIL_WINE};line-height:1.2;margin:0 0 24px;">${escapeHtmlEmail(serviceHeadline)}</div>`;

  // Yugo Asset Protection \u2014 one short line, matching the quote page.
  const coverageLine = `
    <table cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 28px;">
      <tr>
        <td style="border-left:2px solid ${EMAIL_FOREST};padding:10px 0 10px 14px;">
          <div style="${SHELL_EYEBROW}margin:0 0 4px;">Yugo Asset Protection</div>
          <p style="font-size:12px;color:${SHELL_TX2};line-height:1.65;margin:0;">Full replacement or repair coverage to ${formatCurrency(B2B_INCLUDED_COVERAGE)} per shipment is included, wall to wall. Higher declared-value coverage is available for statement pieces.</p>
        </td>
      </tr>
    </table>`;

  // Reuse the computed quote URL to derive the site base for the terms link.
  const baseUrl = d.quoteUrl.split("/quote/")[0];
  const termsLink = `
    <p style="font-size:11px;color:${SHELL_TX3};text-align:center;margin:0 0 20px;line-height:1.6">
      Full <a href="${baseUrl}/terms" style="color:${EMAIL_FOREST} !important;-webkit-text-fill-color:${EMAIL_FOREST};text-decoration:underline;font-weight:600;">Commercial Terms &amp; Conditions</a> govern this quote.
    </p>`;

  return quoteEmailLayout(`
    ${headerBlock}
    ${heading(`Hi${d.clientName ? ` ${d.clientName}` : ""}`)}
    ${bodyText("Your commercial delivery quote is ready. One transparent flat rate with professional logistics from pickup through delivery.")}
    ${expiryNote(d.expiresAt)}
    ${detailsPlain(rows)}
    ${coverageLine}
    ${priceCard("Delivery All Inclusive", total, `+${formatCurrencyEmail(tax)} HST \u00b7 ${paymentLine}`)}
    ${coordinatorBlock(d.coordinatorName, d.coordinatorPhone)}
    ${ctaButton(d.quoteUrl, "VIEW QUOTE & CONFIRM")}
    <p style="font-size:11px;color:${SHELL_TX3};text-align:center;margin:0 0 20px;line-height:1.6">
      Planning regular deliveries? Our <strong style="color:${EMAIL_WINE}">Partner Program</strong> offers priority scheduling, volume pricing, and a dedicated portal.
    </p>
    ${termsLink}
    ${questionsFooter(d.coordinatorName, d.coordinatorPhone)}
  `);
}

/* ─── Template registry ─── */

const TEMPLATE_MAP: Record<string, (d: QuoteTemplateData) => string> = {
  "quote-residential": residentialTemplate,
  "quote-longdistance": longDistanceTemplate,
  "quote-office": officeTemplate,
  "quote-singleitem": singleItemTemplate,
  "quote-whiteglove": whiteGloveTemplate,
  "quote-specialty": specialtyTemplate,
  "quote-event": eventTemplate,
  "quote-labouronly": labourOnlyTemplate,
  "quote-binrental": binRentalTemplate,
  "quote-b2boneoff": b2bOneOffTemplate,
};

export function renderQuoteTemplate(
  template: string,
  data: QuoteTemplateData,
): string {
  const renderer = TEMPLATE_MAP[template];
  if (!renderer) throw new Error(`Unknown quote template: ${template}`);
  return renderer(data);
}
