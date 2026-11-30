import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifyCrewToken, CREW_COOKIE_NAME } from "@/lib/crew-token";

/**
 * Overnight pause / resume for an in-progress job's live tracking.
 *
 * Reuses the existing tracking_sessions row (keeps is_active=true so it stays
 * the current session). On pause the session status becomes "paused" and the
 * crew's prior stage is stored on the checkpoint so resume can restore it.
 * The client treats status="paused" as "resting overnight" (static pin, no
 * live arrow/ETA); the stale-session sweeper and the location endpoint both
 * leave paused sessions alone, so the pause survives the night.
 */
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: NextRequest) {
  const cookieStore = await cookies();
  const token = cookieStore.get(CREW_COOKIE_NAME)?.value;
  const payload = token ? verifyCrewToken(token) : null;
  if (!payload) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const jobType = body.jobType === "delivery" ? "delivery" : "move";
  const rawId = String(body.jobId || "").trim();
  const action = body.action === "resume" ? "resume" : "pause";
  if (!rawId) {
    return NextResponse.json({ error: "jobId required" }, { status: 400 });
  }

  const admin = createAdminClient();
  const isUuid = UUID_RE.test(rawId);

  // Resolve the job and confirm the caller's team owns it.
  let entityId: string;
  let moveStage: string | null = null;
  if (jobType === "delivery") {
    const { data: d } = isUuid
      ? await admin.from("deliveries").select("id, crew_id").eq("id", rawId).maybeSingle()
      : await admin.from("deliveries").select("id, crew_id").ilike("delivery_number", rawId).maybeSingle();
    if (!d || d.crew_id !== payload.teamId) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    entityId = d.id;
  } else {
    const { data: m } = isUuid
      ? await admin.from("moves").select("id, crew_id, stage").eq("id", rawId).maybeSingle()
      : await admin.from("moves").select("id, crew_id, stage").ilike("move_code", rawId.replace(/^#/, "").toUpperCase()).maybeSingle();
    if (!m || m.crew_id !== payload.teamId) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    entityId = m.id;
    moveStage = (m.stage as string | null) ?? null;
  }

  const { data: session } = await admin
    .from("tracking_sessions")
    .select("id, status, checkpoints, is_active")
    .eq("job_id", entityId)
    .eq("job_type", jobType)
    .eq("is_active", true)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!session) {
    return NextResponse.json(
      { error: "No active tracking session to pause" },
      { status: 409 },
    );
  }

  const nowIso = new Date().toISOString();
  const checkpoints = Array.isArray(session.checkpoints)
    ? [...(session.checkpoints as unknown[])]
    : [];

  let newStatus: string;
  if (action === "pause") {
    if (session.status === "paused") {
      return NextResponse.json({ ok: true, paused: true, status: "paused" });
    }
    checkpoints.push({ status: "paused", prevStatus: session.status, at: nowIso });
    newStatus = "paused";
  } else {
    // resume: restore the stage we paused from (stored on the pause checkpoint),
    // else fall back to the move's current stage, else the drive stage.
    const lastPause = [...checkpoints]
      .reverse()
      .find((c) => (c as { status?: string })?.status === "paused") as
      | { prevStatus?: string }
      | undefined;
    newStatus =
      lastPause?.prevStatus || moveStage || "en_route_to_destination";
    checkpoints.push({ status: "resumed", at: nowIso });
  }

  const { error } = await admin
    .from("tracking_sessions")
    .update({ status: newStatus, checkpoints, updated_at: nowIso })
    .eq("id", session.id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    paused: action === "pause",
    status: newStatus,
  });
}
