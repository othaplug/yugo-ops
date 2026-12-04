/**
 * Worked-time math for tracking sessions that can be PAUSED.
 *
 * A session's checkpoints array records pause/resume as it happens:
 *   { status: "paused",  at: <iso> }   // opens a paused interval
 *   { status: "resumed", at: <iso> }   // closes it
 * (Ordinary stage checkpoints use `timestamp` instead of `at`.)
 *
 * "Worked" time is the wall clock from start to end MINUS every paused
 * interval, so an overnight pause never inflates the job duration. An
 * unclosed pause (the crew is paused right now) runs to `end`, which freezes
 * the worked total at the moment they paused.
 */

type CheckpointLike = {
  status?: unknown;
  at?: unknown;
  timestamp?: unknown;
};

function cpTime(c: CheckpointLike): number {
  const raw = c?.at ?? c?.timestamp;
  const t = raw != null ? Date.parse(String(raw)) : NaN;
  return Number.isFinite(t) ? t : NaN;
}

/** Paused intervals [startMs, endMs] from the checkpoints. An open pause runs to `endMs`. */
export function pausedIntervals(
  checkpoints: unknown,
  endMs: number,
): [number, number][] {
  if (!Array.isArray(checkpoints)) return [];
  const intervals: [number, number][] = [];
  let pauseStart: number | null = null;
  for (const raw of checkpoints) {
    const c = raw as CheckpointLike;
    const t = cpTime(c);
    if (!Number.isFinite(t)) continue;
    const st = String(c?.status ?? "").toLowerCase();
    if (st === "paused") {
      if (pauseStart == null) pauseStart = t;
    } else if (pauseStart != null) {
      // any non-paused checkpoint (normally "resumed") closes the interval
      if (t > pauseStart) intervals.push([pauseStart, t]);
      pauseStart = null;
    }
  }
  if (pauseStart != null && endMs > pauseStart) intervals.push([pauseStart, endMs]);
  return intervals;
}

/** Total paused milliseconds across the session. An open pause runs to `endMs`. */
export function pausedMsFromCheckpoints(checkpoints: unknown, endMs: number): number {
  let paused = 0;
  for (const [a, b] of pausedIntervals(checkpoints, endMs)) paused += Math.max(0, b - a);
  return paused;
}

/** True when the most recent pause has no later resume (paused right now). */
export function isCurrentlyPaused(checkpoints: unknown): boolean {
  if (!Array.isArray(checkpoints)) return false;
  let state = false;
  for (const raw of checkpoints) {
    const st = String((raw as CheckpointLike)?.status ?? "").toLowerCase();
    if (st === "paused") state = true;
    else if (st === "resumed") state = false;
  }
  return state;
}

/**
 * Worked milliseconds for a session: (end | now - start) minus paused time.
 * `completedAtIso` freezes the end; otherwise `nowMs` is used.
 */
export function workedMsFromSession(
  startedAtIso: string | null | undefined,
  completedAtIso: string | null | undefined,
  checkpoints: unknown,
  nowMs: number = Date.now(),
): number {
  if (!startedAtIso) return 0;
  const start = Date.parse(startedAtIso);
  if (!Number.isFinite(start)) return 0;
  const end = completedAtIso ? Date.parse(completedAtIso) : nowMs;
  if (!Number.isFinite(end)) return 0;
  const paused = pausedMsFromCheckpoints(checkpoints, end);
  return Math.max(0, end - start - paused);
}
