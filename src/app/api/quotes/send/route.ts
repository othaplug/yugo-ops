import { NextRequest, NextResponse, after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { QUOTE_VALIDITY_DAYS } from "@/lib/quotes/quote-validity";
import { sendEmail, TemplateName } from "@/lib/email/send";
import { getEmailBaseUrl } from "@/lib/email-base-url";
import { syncDealStage } from "@/lib/hubspot/sync-deal-stage";
import { autoCreateHubSpotDealForSentQuote } from "@/lib/hubspot/auto-create-deal-for-quote";
import { buildAllDealProperties } from "@/lib/hubspot/deal-properties-builder";
import { safePatchDeal } from "@/lib/hubspot/safe-deal-write";
import { requireStaff } from "@/lib/api-auth";
import { rateLimit } from "@/lib/rate-limit";
import { getSingleItemQuoteCopy } from "@/lib/quotes/single-item-copy";
import { logAudit } from "@/lib/audit";
import { logActivity } from "@/lib/activity";
import { getCompanyDisplayName } from "@/lib/config";
import { sendQuoteLinkSms } from "@/lib/quote-sms";
import { updateLeadAfterQuoteSent } from "@/lib/leads/update-from-quote";
import { pickupLocationsFromQuote, dropoffLocationsFromQuote } from "@/lib/quotes/quote-address-display";
import { normalizePhone } from "@/lib/phone";
import { getQuoteIdPrefix, quoteNumericSuffixForHubSpot } from "@/lib/quotes/quote-id";
import { quoteRowEligibleForHubSpotDeal } from "@/lib/quotes/hubspot-quote-eligibility";
import { randomBytes } from "crypto";

const SERVICE_TO_TEMPLATE: Record<string, string> = {
  local_move: "quote-residential",
  long_distance: "quote-longdistance",
  office_move: "quote-office",
  single_item: "quote-singleitem",
  white_glove: "quote-whiteglove",
  specialty: "quote-specialty",
  b2b_oneoff: "quote-b2boneoff",
  b2b_delivery: "quote-b2boneoff",
  event: "quote-event",
  labour_only: "quote-labouronly",
  bin_rental: "quote-binrental",
};

const SERVICE_SUBJECT: Record<string, string> = {
  local_move: "Your Move Quote is Ready",
  long_distance: "Your Long Distance Move Quote",
  office_move: "Your Office Move Quote",
  single_item: "Your Delivery Quote",
  white_glove: "Your White Glove Service Quote",
  specialty: "Your Specialty Move Quote",
  b2b_oneoff: "Your Delivery Quote",
  b2b_delivery: "Your Delivery Quote",
  event: "Your Event Logistics Quote",
  labour_only: "Your Service Quote",
  bin_rental: "Your Yugo Bin Rental Quote",
};

function quoteSubject(
  firstName: string,
  quoteId: string,
  serviceType: string,
  eventName?: string | null,
  /** When set for single_item, replaces the default "Your Delivery Quote"
   *  prefix with the residential-aware variant ("Your Move Quote"). */
  singleItemSubjectOverride?: string | null,
  /** When true, the quote has been revised since the client last saw it —
   *  subject leads with "Updated:" so the coordinator's second email
   *  doesn't look like an accidental duplicate. */
  isRevised?: boolean,
): string {
  const namePart = firstName ? `${firstName}, ` : "";
  const prefix = isRevised ? "Updated: " : "";
  if (serviceType === "event" && eventName?.trim()) {
    return `${prefix}${namePart}Your Yugo Event Quote, ${eventName.trim()} (${quoteId})`;
  }
  if (serviceType === "bin_rental") {
    return `${prefix}${namePart}Your Yugo Bin Rental Quote (${quoteId})`;
  }
  if (serviceType === "single_item" && singleItemSubjectOverride?.trim()) {
    return `${prefix}${namePart}${singleItemSubjectOverride.trim()} ${quoteId}`;
  }
  const subjectBase = SERVICE_SUBJECT[serviceType] ?? "Your Quote is Ready";
  return `${prefix}${namePart}${subjectBase} ${quoteId}`;
}

function fmtEmailDay(dateStr: string | null | undefined): string {
  if (!dateStr) return "To be confirmed";
  return new Date(dateStr + "T12:00:00").toLocaleDateString("en-CA", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "America/Toronto",
  });
}

export async function POST(req: NextRequest) {
  try {
    // Automated server-side callers (the scheduled-send cron) authenticate with
    // the shared CRON_SECRET via x-internal-send-secret instead of a staff
    // session, so a job can trigger the EXACT same send path with no logged-in
    // user. Gated strictly on the secret; every downstream use of `user` is
    // already null-safe, so an internal send simply omits the operator identity
    // (coordinator name falls back to platform_config; audit logs userless).
    const internalSecret = req.headers.get("x-internal-send-secret");
    const isInternal =
      !!process.env.CRON_SECRET &&
      typeof internalSecret === "string" &&
      internalSecret === process.env.CRON_SECRET;

    let user: Awaited<ReturnType<typeof requireStaff>>["user"] = null;
    if (!isInternal) {
      const { user: staffUser, error: authError } = await requireStaff();
      if (authError) return authError;
      user = staffUser;
    }

    const rl = rateLimit(
      isInternal ? "quote-send:internal" : `quote-send:${user!.id}`,
      20,
      60_000,
    );
    if (!rl.allowed) {
      return NextResponse.json({ error: "Too many requests" }, { status: 429 });
    }

    const body = (await req.json()) as Record<string, unknown>;
    const quoteId = (body.quoteId ?? body.quote_id) as string | undefined;
    const hubspotDealId = body.hubspot_deal_id ?? body.hubspotDealId;
    const bodyEmail = (body.email ?? body.client_email) as string | undefined;
    const bodyPhoneRaw = (body.phone ?? body.client_phone) as string | undefined;
    const bodyClientName = (body.client_name ?? body.clientName) as string | undefined;
    const leadIdRaw = body.lead_id ?? body.leadId;
    const leadId = typeof leadIdRaw === "string" && leadIdRaw.length > 0 ? leadIdRaw : undefined;

    if (!quoteId || typeof quoteId !== "string") {
      return NextResponse.json({ error: "quoteId is required" }, { status: 400 });
    }

    const supabase = createAdminClient();

    const { data: quote, error: qErr } = await supabase
      .from("quotes")
      .select("*, contacts:contact_id(name, email, phone)")
      .eq("quote_id", quoteId)
      .single();

    if (qErr || !quote) {
      return NextResponse.json(
        { error: "Quote not found", detail: qErr?.message },
        { status: 404 },
      );
    }

    const contact = quote.contacts as {
      name: string;
      email: string | null;
      phone: string | null;
    } | null;

    const clientEmail = (contact?.email?.trim() || bodyEmail?.trim()) || null;
    if (!clientEmail) {
      return NextResponse.json({ error: "Contact has no email address. Enter the client email in the form and try again." }, { status: 400 });
    }

    const phoneFromBody = bodyPhoneRaw?.trim() ? normalizePhone(bodyPhoneRaw) : "";
    const phoneFromContact = contact?.phone?.trim() ? normalizePhone(contact.phone) : "";
    const clientPhone = (phoneFromBody || phoneFromContact) || null;

    const fullName = (contact?.name?.trim() || bodyClientName?.trim()) || "";
    const firstName = fullName ? fullName.split(/\s+/)[0]!.trim() : "";
    const serviceType = quote.service_type as string;
    const template = SERVICE_TO_TEMPLATE[serviceType];
    if (!template) {
      return NextResponse.json(
        { error: `Unknown service_type: ${serviceType}` },
        { status: 400 },
      );
    }

    const baseUrl = getEmailBaseUrl();
    // Embed the public_action_token in the emailed link. Quote ids (YG-…) are
    // guessable, so a tokenless link let anyone enumerate ids to read quotes and
    // (worse) trip the sent→viewed transition + HubSpot "viewed" note on every
    // scrape. The token is the client's ownership proof; the view page only runs
    // those side effects when the request carries the matching token, so
    // enumeration no longer pollutes the CRM or fakes engagement. Reuse the
    // existing token if the quote already has one (idempotent across re-sends).
    const publicActionToken =
      (quote as { public_action_token?: string | null }).public_action_token?.trim() ||
      randomBytes(24).toString("hex");
    const quoteUrl = `${baseUrl}/quote/${quoteId}?token=${publicActionToken}`;

    const factors = (quote.factors_applied ?? {}) as Record<string, unknown>;
    const pickupLocations = pickupLocationsFromQuote(factors, quote.from_address, quote.from_access);
    const dropoffLocations = dropoffLocationsFromQuote(factors, quote.to_address, quote.to_access);

    const binLineItemsRaw = Array.isArray(factors.bin_line_items)
      ? (factors.bin_line_items as { label?: string; amount?: number }[])
      : [];
    const binLineItems =
      binLineItemsRaw.length > 0
        ? binLineItemsRaw
            .filter((x) => x.label && typeof x.amount === "number")
            .map((x) => ({ label: String(x.label), amount: Number(x.amount) }))
        : null;

    let binIncludeLines: string[] | null = null;
    if (serviceType === "bin_rental") {
      const n = Math.floor(Number(factors.bin_count_total) || 0);
      const w = Math.floor(Number(factors.bin_wardrobe_boxes) || 0);
      const lines: string[] = [];
      if (n > 0) lines.push(`${n} plastic bins (27×16×13")`);
      if (w > 0) lines.push(`${w} wardrobe boxes (provided on move day)`);
      lines.push("Zip ties (1 per bin)");
      if (factors.bin_packing_paper === true) lines.push("Packing paper");
      if (factors.bin_material_delivery_charged === true) {
        lines.push("Material delivery");
      } else if (factors.bin_linked_move_id) {
        lines.push("Delivery included with your Yugo move");
      }
      binIncludeLines = lines;
    }

    const { data: coordConfig } = await supabase
      .from("platform_config")
      .select("key, value")
      .in("key", ["coordinator_name", "coordinator_phone", "quote_expiry_days"]);

    // Coordinator name precedence:
    //   1) quote.factors_applied.coordinator_name -- the per-quote
    //      value the operator typed into the form on create. THIS
    //      was the missing link before today; YG-30348 had
    //      'Jon' in factors but the route never looked there, so
    //      the email rendered with the global config or the literal
    //      'Yugo' fallback.
    //   2) platform_config.coordinator_name -- global override.
    //   3) operator profile name / auth email local-part -- last
    //      resort so the email is never sent with an empty
    //      coordinator block.
    let coordinatorName: string | null = null;
    const factorsCoord = (factors as Record<string, unknown>)
      ?.coordinator_name;
    if (typeof factorsCoord === "string" && factorsCoord.trim()) {
      coordinatorName = factorsCoord.trim();
    }
    if (!coordinatorName) {
      coordinatorName =
        coordConfig?.find((c) => c.key === "coordinator_name")?.value || null;
    }
    const coordinatorPhone =
      coordConfig?.find((c) => c.key === "coordinator_phone")?.value || null;
    if (!coordinatorName && user) {
      // Fall back to the sender's Settings profile ("Full Name" on
      // Personal & profile). Stored in platform_users.name — NOT the
      // profiles table (that lookup returned nothing and dropped to
      // email local-part "Othaplug").
      const { data: pu } = await supabase
        .from("platform_users")
        .select("name")
        .eq("user_id", user.id)
        .maybeSingle();
      const puName = ((pu as { name?: string | null } | null)?.name ?? "").trim();
      if (puName) coordinatorName = puName;
    }
    // Firm global rule: every quote is valid for exactly QUOTE_VALIDITY_DAYS (7)
    // days. This ignores the per-service quote_expiry_policy and quote_expiry_days
    // config so the send route and the generate route always agree.
    const effectiveExpiryDays = QUOTE_VALIDITY_DAYS;

    const eventNameForSubject = (factors.event_name as string) ?? null;
    // For single_item, the subject prefix mirrors the residential/commercial
    // detection on the quote page itself — see src/lib/quotes/single-item-copy.ts.
    let singleItemSubjectOverride: string | null = null;
    if (serviceType === "single_item") {
      const copy = getSingleItemQuoteCopy({
        from_access: (quote as { from_access?: string | null }).from_access,
        to_access: (quote as { to_access?: string | null }).to_access,
        walkthrough_notes: (quote as { walkthrough_notes?: string | null }).walkthrough_notes,
        booking_notes: (quote as { booking_notes?: string | null }).booking_notes,
        quote_items: (quote as { quote_items?: unknown }).quote_items,
        scalars: {
          item_description: factors.item_description as string | null | undefined,
          item_category: factors.item_category as string | null | undefined,
          item_weight_class: factors.weight_class as string | null | undefined,
          assembly_needed: factors.assembly as string | null | undefined,
          stair_carry: factors.stair_carry as boolean | null | undefined,
          stair_flights: factors.stair_flights as number | null | undefined,
          number_of_items: factors.single_item_quantity as number | null | undefined,
        },
      });
      singleItemSubjectOverride = copy.emailSubject;
    }
    const isRevisedForEmail = Boolean(
      (quote as { is_revised?: boolean | null }).is_revised,
    );
    const subject = quoteSubject(
      firstName,
      quoteId,
      serviceType,
      eventNameForSubject,
      singleItemSubjectOverride,
      isRevisedForEmail,
    );
    const platformCompanyName = await getCompanyDisplayName();

    // Use the operator's stored move_size verbatim. This route used to
    // silently coerce "1br" → "2br" when inventory_score ≥ 28 OR item
    // count ≥ 14 AND mutated the `quotes` row to match — so an operator
    // who picked 1BR could send an email saying "2 Bedroom" and find
    // their quote rewritten to 2BR with no warning anywhere.
    //
    // The pricing engine already scales prices via inventory_modifier,
    // so a heuristic size bump is not needed for billing. If the
    // operator's selection looks wrong for the inventory entered, the
    // admin form already surfaces inventory_warnings on the live
    // preview — that's where any nudge belongs, not here on send.
    const moveSize = (quote.move_size as string | null) ?? null;

    type EventLegEmailRow = {
      label: string;
      deliveryDay: string;
      returnDay: string;
      origin: string;
      venue: string;
      crewLine: string;
      delivery: number;
      ret: number;
      legSubtotal: number;
    };
    let eventLegBlocks: EventLegEmailRow[] | undefined;
    if (serviceType === "event") {
      const isEvMulti = factors.event_mode === "multi" && Array.isArray(factors.event_legs);
      const truckLbl = quote.truck_primary ? String(quote.truck_primary) : "Sprinter";
      if (isEvMulti) {
        const legs = factors.event_legs as Array<Record<string, unknown>>;
        const setupFeeEmail = Number(factors.setup_fee ?? 0);
        const overrideTotal = Number(quote.custom_price ?? 0);
        const subTotalEmail = overrideTotal - setupFeeEmail;

        // Equal split when all legs share the same scope
        const refLeg = legs[0];
        const legsAreEqual =
          legs.length > 1 &&
          legs.every(
            (l) =>
              l.event_crew === refLeg.event_crew &&
              l.event_hours === refLeg.event_hours &&
              l.same_day === refLeg.same_day,
          );

        // Proportional scale factor for unequal legs
        const engineLegSum = legs.reduce(
          (a, l) => a + Number(l.delivery_charge ?? 0) + Number(l.return_charge ?? 0),
          0,
        );
        const needsScale = !legsAreEqual && engineLegSum > 0 && Math.abs(engineLegSum - subTotalEmail) > 1;

        let remaining = subTotalEmail;
        eventLegBlocks = legs.map((leg, idx) => {
          const rawDel = Number(leg.delivery_charge ?? 0);
          const rawRet = Number(leg.return_charge ?? 0);
          const isSameDay = !!leg.same_day;
          const isLast = idx === legs.length - 1;

          let legDisplay: number;
          if (legsAreEqual) {
            const perLeg = Math.floor(subTotalEmail / legs.length);
            legDisplay = isLast ? remaining : perLeg;
            remaining -= isLast ? 0 : perLeg;
          } else if (needsScale) {
            const scaled = isLast ? remaining : Math.round(((rawDel + rawRet) / engineLegSum) * subTotalEmail);
            legDisplay = scaled;
            remaining -= isLast ? 0 : scaled;
          } else {
            legDisplay = rawDel + rawRet;
          }

          return {
            label: String(leg.label ?? "Event"),
            deliveryDay: fmtEmailDay(leg.delivery_date as string),
            returnDay: fmtEmailDay(leg.return_date as string),
            origin: String(leg.from_address ?? quote.from_address ?? ""),
            venue: String(leg.to_address ?? ""),
            crewLine: `${leg.event_crew ?? quote.est_crew_size ?? 2} movers · ${truckLbl}`,
            delivery: isSameDay ? legDisplay : Math.round(legDisplay * rawDel / Math.max(rawDel + rawRet, 1)),
            ret: isSameDay ? 0 : legDisplay - Math.round(legDisplay * rawDel / Math.max(rawDel + rawRet, 1)),
            legSubtotal: legDisplay,
            sameDay: isSameDay,
          };
        });
      } else {
        const del = Number(factors.delivery_charge ?? 0);
        const ret = Number(factors.return_charge ?? 0);
        eventLegBlocks = [
          {
            label: ((factors.event_name as string) || "Event").trim(),
            deliveryDay: fmtEmailDay(quote.move_date),
            returnDay: fmtEmailDay((factors.return_date as string) ?? quote.move_date),
            origin: String(quote.from_address ?? ""),
            venue: String(quote.to_address ?? ""),
            crewLine: `${quote.est_crew_size ?? factors.event_crew ?? 2} movers · ${truckLbl}`,
            delivery: del,
            ret,
            legSubtotal: del + ret,
          },
        ];
      }
    }

    const result = await sendEmail({
      to: clientEmail,
      subject,
      template: template as TemplateName,
      data: {
        clientName: firstName,
        quoteId,
        quoteUrl,
        serviceType,
        // Templates can conditionally render "This is a revised version
        // of your quote" copy when isRevised is true (populated from the
        // quotes.is_revised flag stamped by the generate route's isUpdate
        // branch). Existing templates ignore fields they don't reference,
        // so this is safe to pass unconditionally.
        isRevised: isRevisedForEmail,
        expiresAt: quote.expires_at ?? null,
        fromAddress: quote.from_address,
        toAddress: quote.to_address,
        fromAccess: quote.from_access ?? null,
        toAccess: quote.to_access ?? null,
        pickupLocations,
        dropoffLocations,
        moveDate: quote.move_date,
        arrivalWindow:
          (typeof quote.arrival_window === "string" && quote.arrival_window.trim()) ||
          (typeof quote.preferred_time === "string" && quote.preferred_time.trim())
            ? String(quote.arrival_window || quote.preferred_time).trim()
            : null,
        moveSize,
        companyName: (factors.company_name as string) ?? platformCompanyName,
        itemDescription: (factors.item_description as string) ?? null,
        itemCategory: (factors.item_category as string) ?? null,
        projectType: (factors.project_type as string) ?? null,
        distance: factors.distance_km ? `${factors.distance_km} km` : null,
        estCrewSize: quote.est_crew_size != null ? Number(quote.est_crew_size) : null,
        estHours: quote.est_hours != null ? Number(quote.est_hours) : null,
        truckSize: quote.truck_primary ? String(quote.truck_primary) : null,
        tiers: quote.tiers ?? null,
        customPrice: quote.custom_price ? Number(quote.custom_price) : null,
        coordinatorName,
        coordinatorPhone,
        recommendedTier: quote.recommended_tier ?? "signature",
        // Office: surface the recommended tier's day count so the
        // office email template renders a date range (Jul 11 - Jul
        // 12) for multi-day moves instead of a single date.
        officeDayCount: (() => {
          if (serviceType !== "office_move") return null;
          const perTier = (factors as Record<string, unknown>)
            .office_per_tier_days as Record<string, number> | undefined;
          if (!perTier) return null;
          const tier = (
            (quote.recommended_tier as string | null) ?? "priority"
          ).toLowerCase();
          const days = perTier[tier];
          return typeof days === "number" && days > 0 ? days : null;
        })(),
        // Feed presentation_mode through so the residential email
        // honors the operator's layout choice (Estate-featured / Estate-
        // only / comparison). Without this the email always rendered
        // the 3-tier comparison layout regardless of what the admin
        // form had stored.
        presentationMode:
          typeof quote.presentation_mode === "string" &&
          (quote.presentation_mode === "comparison" ||
            quote.presentation_mode === "estate_featured" ||
            quote.presentation_mode === "estate_only")
            ? quote.presentation_mode
            : null,
        // Event
        eventName: (factors.event_name as string) ?? null,
        eventReturnDate: (factors.return_date as string) ?? null,
        eventDeliveryCharge: (factors.delivery_charge as number) ?? null,
        eventSetupFee: (factors.setup_fee as number) ?? null,
        eventReturnCharge: (factors.return_charge as number) ?? null,
        eventLegBlocks,
        eventDeposit: quote.deposit_amount != null ? Number(quote.deposit_amount) : null,
        // Labour Only
        labourCrewSize: (factors.crew_size as number) ?? null,
        labourHours: (factors.hours as number) ?? null,
        labourRate: (factors.labour_rate as number) ?? null,
        labourVisits: (factors.visits as number) ?? null,
        labourDescription: (factors.labour_description as string) ?? null,
        // B2B One-Off
        b2bBusinessName: (factors.b2b_business_name as string) ?? null,
        b2bItems: Array.isArray(factors.b2b_items)
          ? (factors.b2b_items as string[]).join(", ")
          : null,
        b2bVerticalCode: (factors.b2b_vertical_code as string) ?? null,
        b2bHandlingType:
          typeof factors.b2b_handling_type === "string" && factors.b2b_handling_type.trim()
            ? factors.b2b_handling_type
            : null,
        b2bPaymentMethod:
          typeof factors.b2b_payment_method === "string"
            ? factors.b2b_payment_method
            : null,
        b2bInvoiceTerms:
          typeof factors.b2b_invoice_terms === "string"
            ? factors.b2b_invoice_terms
            : null,
        b2bDeliveryWindow:
          typeof factors.b2b_delivery_window === "string" && factors.b2b_delivery_window.trim()
            ? factors.b2b_delivery_window
            : null,
        binBundleLabel: (factors.bin_bundle_label as string) ?? null,
        binDropOffDate: (factors.bin_drop_off_date as string) ?? null,
        binPickupDate: (factors.bin_pickup_date as string) ?? null,
        binMoveDate: (factors.bin_move_date as string) ?? quote.move_date,
        binDeliveryAddress: quote.to_address ?? null,
        binPickupAddress: quote.from_address ?? null,
        binLineItems,
        binSubtotal:
          typeof factors.bin_subtotal === "number"
            ? factors.bin_subtotal
            : quote.custom_price != null
              ? Number(quote.custom_price)
              : null,
        binTax: typeof factors.bin_tax === "number" ? factors.bin_tax : null,
        binGrandTotal:
          typeof factors.bin_grand_total === "number"
            ? factors.bin_grand_total
            : quote.deposit_amount != null
              ? Number(quote.deposit_amount)
              : null,
        binIncludeLines,
      },
    });

    if (!result.success) {
      return NextResponse.json(
        { error: "Failed to send email", detail: result.error },
        { status: 500 },
      );
    }

    const smsResult = await sendQuoteLinkSms({
      phone: clientPhone,
      quoteId,
      firstName,
      serviceType,
      eventName: (factors.event_name as string) ?? null,
      // Carry the public_action_token in the SMS link too (not just email), so a
      // client who opens from the text message is recognized as the client and
      // their engagement is tracked. Without it the SMS link was tokenless and
      // the client-only engagement gate would drop those views.
      quoteUrl,
    });
    if (!smsResult.ok) {
      console.warn("[quotes/send] quote SMS failed:", smsResult.skipped);
    }

    const now = new Date();
    await supabase
      .from("quotes")
      .update({
        status: "sent",
        sent_at: now.toISOString(),
        quote_url: quoteUrl,
        expires_at: new Date(now.getTime() + effectiveExpiryDays * 86_400_000).toISOString(),
        // Persist the token that was baked into quoteUrl above (idempotent).
        public_action_token: publicActionToken,
      })
      .eq("quote_id", quoteId);

    if (quote.contact_id && clientEmail) {
      const contactUpdate: { email: string; name?: string; phone?: string } = { email: clientEmail.trim() };
      if (fullName.trim()) contactUpdate.name = fullName.trim();
      if (phoneFromBody.length >= 10) {
        contactUpdate.phone = phoneFromBody;
      }
      await supabase
        .from("contacts")
        .update(contactUpdate)
        .eq("id", quote.contact_id);
    }

    const bodyHs =
      hubspotDealId != null && typeof hubspotDealId === "string" && hubspotDealId.trim()
        ? hubspotDealId.trim()
        : null;
    if (bodyHs && !quote.hubspot_deal_id) {
      await supabase.from("quotes").update({ hubspot_deal_id: bodyHs }).eq("quote_id", quoteId);
      (quote as { hubspot_deal_id?: string }).hubspot_deal_id = bodyHs;
    }

    let effectiveDealId =
      bodyHs ||
      (typeof quote.hubspot_deal_id === "string" && quote.hubspot_deal_id.trim()
        ? quote.hubspot_deal_id.trim()
        : null);

    let hubspotDuplicate:
      | { dealId: string; dealName: string; dealStageId: string }
      | undefined;

    const hsToken = process.env.HUBSPOT_ACCESS_TOKEN;
    let hubspotAutoCreateFailed = false;
    if (
      !effectiveDealId &&
      hsToken &&
      quoteRowEligibleForHubSpotDeal(quote as Record<string, unknown>)
    ) {
      const lName = fullName ? fullName.split(/\s+/).slice(1).join(" ").trim() : "";
      const created = await autoCreateHubSpotDealForSentQuote({
        sb: supabase,
        quote: quote as Record<string, unknown>,
        quoteIdText: quoteId,
        quoteUrl,
        clientEmail,
        firstName,
        lastName: lName,
        clientPhone: clientPhone || undefined,
      });
      if (created?.status === "created" && created.dealId) {
        await supabase.from("quotes").update({ hubspot_deal_id: created.dealId }).eq("quote_id", quoteId);
        effectiveDealId = created.dealId;
      } else if (created?.status === "duplicate") {
        hubspotDuplicate = {
          dealId: created.existingDealId,
          dealName: created.existingDealName,
          dealStageId: created.existingDealStageId,
        };
      } else {
        /* null: missing pipeline or stage in platform config, token scope, or HubSpot create error */
        hubspotAutoCreateFailed = true;
      }
    }

    if (effectiveDealId && hsToken) {
      const idPrefix = await getQuoteIdPrefix(supabase);
      const jobNoSuffix = quoteNumericSuffixForHubSpot(quoteId, idPrefix);

      const curatedPrice =
        (quote.tiers as Record<string, { price: number }> | null)?.essential?.price ??
        (quote.tiers as Record<string, { price: number }> | null)?.curated?.price ??
        (quote.tiers as Record<string, { price: number }> | null)?.essentials?.price ??
        quote.custom_price;

      const fName = fullName ? fullName.split(/\s+/)[0]!.trim() : "";
      const lName = fullName ? fullName.split(/\s+/).slice(1).join(" ").trim() : "";

      // Build the deal property payload through the single source of truth.
      // The earlier inline writes used raw slugs (e.g. access="ground_floor",
      // service_type="local_move", move_size="1br") which HubSpot rejects
      // for the enum dropdowns — the whole PATCH 400'd and left the deal
      // empty even though auto-create had populated it. The builder maps
      // every slug to the portal's allowed enum value, or omits the field
      // if no mapping exists.
      const factors =
        (quote.factors_applied as { b2b_business_name?: string; business_name?: string } | null) ??
        null;
      const dealProps: Record<string, string> = {
        quote_url: quoteUrl,
        ...buildAllDealProperties({
          jobId: quoteId,
          jobNumber: jobNoSuffix,
          firstName: fName,
          lastName: lName,
          fromAddress: quote.from_address,
          toAddress: quote.to_address,
          fromAccess: quote.from_access,
          toAccess: quote.to_access,
          serviceType: quote.service_type,
          moveDate: quote.move_date,
          moveSize: quote.move_size,
          subtotal: typeof curatedPrice === "number" ? curatedPrice : null,
          tierSelected: quote.recommended_tier as string | null | undefined,
          isPmMove: false,
          businessName: factors?.b2b_business_name ?? factors?.business_name ?? null,
        }),
      };
      // First/last name also get the standard contact-shaped mirrors so the
      // dealname banner and contact card show the right values.
      if (fName) dealProps.firstname = fName;
      if (lName) dealProps.lastname = lName;
      if (curatedPrice != null) dealProps.amount = String(curatedPrice);

      // Run both HubSpot writes inside `after()` so Vercel keeps the
      // serverless function alive long enough for the PATCH + stage sync
      // to complete after the response. Otherwise the function dies
      // mid-call and the deal stays partially populated.
      const dealIdForSync = effectiveDealId;
      after(async () => {
        try {
          await safePatchDeal(hsToken, dealIdForSync, dealProps);
          await syncDealStage(dealIdForSync, "quote_sent");
        } catch (err) {
          console.error("[quotes/send] hubspot patch+stage:", err);
        }
      });
    }

    await logAudit({
      userId: user?.id,
      userEmail: user?.email,
      action: "send_quote",
      resourceType: "quote",
      resourceId: quoteId,
      details: { method: body.method ?? "email" },
    });

    await logActivity({
      entity_type: "quote",
      entity_id: quoteId,
      event_type: "sent",
      description: `Quote sent to ${fullName || clientEmail}, ${quoteId}`,
      icon: "mail",
    });

    if (leadId && quote.id) {
      await updateLeadAfterQuoteSent(supabase, {
        leadId,
        quoteUuid: quote.id as string,
        performedByUserId: user?.id ?? null,
      }).catch((e) => console.warn("[quotes/send] lead update:", e));
    }

    return NextResponse.json({
      success: true,
      emailId: result.id,
      ...(hubspotDuplicate ? { hubspotDuplicate } : {}),
      ...(hubspotAutoCreateFailed ? { hubspotAutoCreateFailed: true } : {}),
    });
  } catch (err) {
    console.error("[quotes/send]", err);
    return NextResponse.json(
      { error: "Internal error", detail: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
