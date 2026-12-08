import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getEmailBaseUrl } from "@/lib/email-base-url";

/**
 * Scheduled quote send.
 *
 * A coordinator can queue a quote to go out at a future moment by stamping an
 * absolute UTC ISO timestamp on `quotes.factors_applied.scheduled_send_at`.
 * This cron (every ~15 min) finds quotes whose scheduled time has passed and
 * that have NOT already been sent, and triggers the real send path by POSTing
 * to /api/quotes/send with the internal secret — so the client email, SMS and
 * HubSpot deal are produced by the single source of truth, never a copy.
 *
 * Idempotent: the send flips status -> "sent", and we also clear
 * scheduled_send_at (recording scheduled_send_done_at), so a quote can never be
 * double-sent even if a run overlaps.
 *
 * Statuses that mean "already handled, do not auto-send": sent / accepted /
 * declined / expired / cancelled.
 */

const ALREADY_HANDLED = new Set([
  "sent",
  "accepted",
  "declined",
  "expired",
  "cancelled",
]);

export async function GET(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient();
  const baseUrl = getEmailBaseUrl();
  const nowIso = new Date().toISOString();

  // Due = scheduled_send_at present and <= now. ISO-UTC (…Z) strings compare
  // lexicographically, so the JSONB text comparison is correct.
  const { data: rows, error } = await admin
    .from("quotes")
    .select("quote_id, status, factors_applied")
    .not("factors_applied->>scheduled_send_at", "is", null)
    .lte("factors_applied->>scheduled_send_at", nowIso);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const due = (rows ?? []).filter(
    (r) => !ALREADY_HANDLED.has(String(r.status ?? "").toLowerCase()),
  );

  const results: Array<{ quoteId: string; ok: boolean; detail?: string }> = [];

  for (const row of due) {
    const quoteId = row.quote_id as string;
    try {
      const resp = await fetch(`${baseUrl}/api/quotes/send`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-internal-send-secret": process.env.CRON_SECRET!,
        },
        body: JSON.stringify({ quoteId, method: "scheduled" }),
      });
      const ok = resp.ok;
      let detail: string | undefined;
      if (!ok) {
        detail = await resp.text().catch(() => `HTTP ${resp.status}`);
      }

      // Clear the schedule regardless of the result: on success the quote is
      // now "sent"; on failure we stop retrying automatically so a broken
      // quote doesn't email the client on every 15-min tick. A failure is
      // surfaced in the response for the operator to act on.
      const fa = {
        ...((row.factors_applied as Record<string, unknown>) ?? {}),
      };
      delete (fa as Record<string, unknown>).scheduled_send_at;
      fa.scheduled_send_done_at = nowIso;
      if (!ok) fa.scheduled_send_error = String(detail ?? "").slice(0, 300);
      await admin
        .from("quotes")
        .update({ factors_applied: fa })
        .eq("quote_id", quoteId);

      results.push({ quoteId, ok, ...(detail ? { detail } : {}) });
    } catch (e) {
      results.push({
        quoteId,
        ok: false,
        detail: e instanceof Error ? e.message : String(e),
      });
    }
  }

  return NextResponse.json({
    ok: true,
    checked: rows?.length ?? 0,
    sent: results.filter((r) => r.ok).length,
    failed: results.filter((r) => !r.ok).length,
    results,
  });
}
