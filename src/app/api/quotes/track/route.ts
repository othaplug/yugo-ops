import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { rateLimit } from "@/lib/rate-limit";
import { getFeatureConfig } from "@/lib/platform-settings";
import { logActivity } from "@/lib/activity";
import { isStaffSession } from "@/lib/api-auth";

const LEGACY_EVENTS = new Set([
  "quote_viewed",
  "tier_selected",
  "addon_toggled",
  "contract_started",
  "contract_signed",
  "payment_started",
  "quote_abandoned",
]);

const ENGAGEMENT_EVENTS = new Set([
  "page_view",
  "tier_clicked",
  "tier_hovered",
  "addon_toggled",
  "contract_viewed",
  "payment_started",
  "payment_abandoned",
  "comparison_viewed",
  "call_crew_clicked",
  "page_exit",
  "engagement_ping",
]);

export async function POST(req: Request) {
  try {
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    const rl = rateLimit(`qt:${ip}`, 60, 60_000);
    if (!rl.allowed) {
      return NextResponse.json({ error: "Too many requests" }, { status: 429 });
    }

    const body = await req.json();
    const {
      quote_id,
      event_type,
      metadata,
      event_data,
      session_duration_seconds,
      device_type,
      token,
    } = body as {
      quote_id?: string;
      event_type?: string;
      metadata?: Record<string, unknown>;
      event_data?: Record<string, unknown>;
      session_duration_seconds?: number;
      device_type?: string;
      token?: string;
    };

    if (!quote_id || !event_type) {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }

    const supabase = createAdminClient();

    const { data: quoteRow } = await supabase
      .from("quotes")
      .select("id, status, public_action_token")
      .eq("quote_id", quote_id)
      .maybeSingle();

    if (!quoteRow) {
      return NextResponse.json({ error: "Quote not found" }, { status: 404 });
    }

    // Draft opens are coordinator previews; do not log client engagement or legacy events.
    if (String(quoteRow.status || "").toLowerCase() === "draft") {
      return NextResponse.json({ ok: true });
    }

    // Engagement is CLIENT-ONLY. The emailed/texted link carries the quote's
    // public_action_token; a genuine client view always presents it. Reject any
    // request whose token is missing or wrong — this drops internal QA opens,
    // blind id enumeration, and direct POSTs, so the activity feed, view counts
    // and sent->viewed promotion reflect only the real client. (Client also
    // gates emission; this is the authoritative server check.)
    const expectedToken = (quoteRow.public_action_token || "").trim();
    if (!expectedToken || typeof token !== "string" || token.trim() !== expectedToken) {
      return NextResponse.json({ ok: true, skipped: "no_client_token" });
    }

    // Same idea for sent quotes: if the request carries a logged-in Yugo
    // staff session, this is an admin "preview as client" open, not a real
    // customer view. Dropping it keeps quote_engagement, quote_events,
    // AND the activity feed clean of internal noise. Added 2026-06-25
    // after Oche flagged that admin opens of /quote/[id] were inflating
    // view counts and producing "Quote viewed by client" entries on the
    // admin activity feed for quotes the customer had not actually opened.
    if (await isStaffSession()) {
      return NextResponse.json({ ok: true, skipped: "staff_session" });
    }

    // A genuine client view promotes a SENT (or reactivated) quote to VIEWED
    // and stamps viewed_at, so the pipeline list badge — which reads
    // quotes.status — reflects engagement. Previously engagement was only
    // logged to quote_engagement (powering the detail page) and the status was
    // never advanced, so a viewed quote kept reading "Sent" forever (YG-30446).
    // Guarded via the status filter so it is idempotent (a later page_view is a
    // no-op once viewed) and never clobbers a further lifecycle state
    // (accepted / expired / lost) or a draft / staff preview (handled above).
    // The expiry cron already treats "viewed" like "sent", so a viewed quote
    // still expires on schedule.
    if (event_type === "page_view" || event_type === "quote_viewed") {
      const cur = String(quoteRow.status || "").toLowerCase();
      if (cur === "sent" || cur === "reactivated") {
        await supabase
          .from("quotes")
          .update({ status: "viewed", viewed_at: new Date().toISOString() })
          .eq("id", quoteRow.id)
          .in("status", ["sent", "reactivated"]);
      }
    }

    const cfg = await getFeatureConfig(["quote_engagement_tracking"]);
    const trackingEnabled = cfg.quote_engagement_tracking === "true";

    if (LEGACY_EVENTS.has(event_type)) {
      await supabase.from("quote_events").insert({
        quote_id,
        event_type,
        metadata: metadata ?? event_data ?? {},
      });
    }

    if (trackingEnabled && ENGAGEMENT_EVENTS.has(event_type)) {
      await supabase.from("quote_engagement").insert({
        quote_id: quoteRow.id,
        event_type,
        event_data: event_data ?? metadata ?? {},
        session_duration_seconds: session_duration_seconds ?? null,
        device_type: device_type ?? null,
      });
    }

    // Feed notable client engagement events to the admin activity feed
    const activityMap: Record<string, { description: string; icon: "quote" | "pen" | "payment" | "mail" }> = {
      quote_viewed:     { description: `Quote viewed by client, ${quote_id}`, icon: "quote" },
      tier_selected:    { description: `Client selected a tier, ${quote_id}${metadata?.tier ? ` (${metadata.tier})` : ""}`, icon: "quote" },
      contract_started: { description: `Client started contract, ${quote_id}`, icon: "pen" },
      contract_signed:  { description: `Contract signed by client, ${quote_id}`, icon: "pen" },
      payment_started:  { description: `Client started payment, ${quote_id}`, icon: "payment" },
    };
    const activityEntry = activityMap[event_type];
    if (activityEntry) {
      await logActivity({
        entity_type: "quote",
        entity_id: quote_id,
        event_type,
        description: activityEntry.description,
        icon: activityEntry.icon,
      });
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }
}
