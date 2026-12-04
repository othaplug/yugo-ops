import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAuth } from "@/lib/api-auth";
import { isSuperAdminEmail } from "@/lib/super-admin";
import {
  workedMsFromSession,
  isCurrentlyPaused,
} from "@/lib/tracking/paused-duration";

/** GET: Current or last tracking session duration for this move (admin). */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, error: authError } = await requireAuth();
  if (authError) return authError;

  const db = createAdminClient();
  const { data: platformUser } = await db.from("platform_users").select("role").eq("user_id", user.id).maybeSingle();
  const isAdmin = isSuperAdminEmail(user.email) || ["owner", "admin", "manager"].includes(platformUser?.role || "");
  if (!isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { id: moveId } = await params;
  if (!moveId) return NextResponse.json({ error: "Move id required" }, { status: 400 });

  const { data: session } = await db
    .from("tracking_sessions")
    .select("started_at, completed_at, is_active, status, checkpoints")
    .eq("job_id", moveId)
    .eq("job_type", "move")
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!session)
    return NextResponse.json({
      startedAt: null,
      completedAt: null,
      isActive: false,
      paused: false,
      workedMs: 0,
      ticking: false,
      serverNow: Date.now(),
    });

  const paused =
    String(session.status ?? "").toLowerCase() === "paused" ||
    isCurrentlyPaused(session.checkpoints);
  const now = Date.now();
  // Worked time EXCLUDES any paused interval (an open pause freezes it).
  const workedMs = workedMsFromSession(
    session.started_at,
    session.completed_at ?? null,
    session.checkpoints,
    now,
  );
  // Only tick on the client while the job is actively running (not done, not paused).
  const ticking = !!session.is_active && !session.completed_at && !paused;

  return NextResponse.json({
    startedAt: session.started_at,
    completedAt: session.completed_at ?? null,
    isActive: !!session.is_active,
    paused,
    workedMs,
    ticking,
    serverNow: now,
  });
}
