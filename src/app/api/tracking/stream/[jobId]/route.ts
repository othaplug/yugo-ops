import { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifyTrackToken } from "@/lib/track-token";
import { verifyDeliveryTrackAccess } from "@/lib/delivery-tracking-tokens";
import { isUuid } from "@/lib/move-code";
import { isDeliveryId } from "@/lib/delivery-number";
import { rateLimit } from "@/lib/rate-limit";

const POLL_MS = 5000;

/** GET SSE stream for a single job. Client passes token for auth. */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ jobId: string }> }
) {
  const { jobId } = await params;
  const token = req.nextUrl.searchParams.get("token") || "";
  const jobTypeParam = req.nextUrl.searchParams.get("jobType") || "";

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "anon";
  const rl = rateLimit(`track-sse:${ip}:${token.slice(0, 48)}`, 20, 60_000);
  if (!rl.allowed) {
    return new Response("Too many requests", { status: 429 });
  }

  const admin = createAdminClient();
  let entityId: string;
  let jobType: "move" | "delivery";

  if (jobTypeParam === "delivery" || isDeliveryId(jobId)) {
    const { data: d } = isUuid(jobId)
      ? await admin.from("deliveries").select("id").eq("id", jobId).single()
      : await admin.from("deliveries").select("id").ilike("delivery_number", jobId).single();
    if (!d) return new Response("Not found", { status: 404 });
    const okDel = await verifyDeliveryTrackAccess(d.id, token);
    if (!okDel) return new Response("Unauthorized", { status: 401 });
    entityId = d.id;
    jobType = "delivery";
  } else {
    const { data: m } = isUuid(jobId)
      ? await admin.from("moves").select("id").eq("id", jobId).single()
      : await admin.from("moves").select("id").ilike("move_code", jobId.replace(/^#/, "").toUpperCase()).single();
    if (!m) return new Response("Not found", { status: 404 });
    if (!verifyTrackToken("move", m.id, token)) return new Response("Unauthorized", { status: 401 });
    entityId = m.id;
    jobType = "move";
  }

  const encoder = new TextEncoder();
  let intervalId: ReturnType<typeof setInterval> | null = null;

  const stream = new ReadableStream({
    async start(controller) {
      let lastCheckpoints = "";
      let lastLocation = "";

      const send = (event: string, data: object) => {
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          // controller may be closed
        }
      };

      const poll = async () => {
        try {
          const { data: session } = await admin
            .from("tracking_sessions")
            .select("status, last_location, checkpoints, is_active")
            .eq("job_id", entityId)
            .eq("job_type", jobType)
            // Prefer the ACTIVE session: a stale completed session from an
            // earlier project day (pack/load) must not win over the live one.
            .order("is_active", { ascending: false })
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();

          // Only stream status/location from an ACTIVE session. A left-over
          // completed session (prior day) would otherwise push status
          // "completed" and make the client mark an in-progress move as done.
          if (session && session.is_active) {
            const cpStr = JSON.stringify(session.checkpoints || []);
            const locStr = JSON.stringify(session.last_location || {});
            if (cpStr !== lastCheckpoints) {
              lastCheckpoints = cpStr;
              send("checkpoint", { status: session.status, checkpoints: session.checkpoints });
            }
            if (locStr !== lastLocation) {
              lastLocation = locStr;
              if (session.last_location) send("location", session.last_location);
            }
          }
        } catch {
          send("error", { type: "poll_error" });
        }
      };

      await poll();
      intervalId = setInterval(poll, POLL_MS);
      req.signal.addEventListener("abort", () => {
        if (intervalId) clearInterval(intervalId);
        try { controller.close(); } catch { /* already closed */ }
      });
    },
    cancel() {
      if (intervalId) clearInterval(intervalId);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
