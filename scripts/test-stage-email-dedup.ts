/**
 * Tests for the crew-update email dedup guard (sendGuardedStageEmail).
 * No DB: an in-memory fake Supabase table enforces the same partial unique
 * index as prod (unique notification_key WHERE status IN ('sent','pending')).
 *
 * Run: npx tsx scripts/test-stage-email-dedup.ts
 */
import { sendGuardedStageEmail } from "@/lib/notifications/stage-notification";

type Row = Record<string, unknown> & { id: string; status: string; notification_key: string | null };

class FakeNotificationLog {
  rows: Row[] = [];
  private seq = 0;
  insert(payload: Record<string, unknown>) {
    const self = this;
    return {
      select() {
        return {
          async single() {
            const key = (payload.notification_key as string | null) ?? null;
            if (key) {
              const clash = self.rows.find(
                (r) => r.notification_key === key && (r.status === "sent" || r.status === "pending"),
              );
              if (clash) return { data: null, error: { code: "23505", message: "duplicate key" } };
            }
            const id = `row-${++self.seq}`;
            self.rows.push({ id, ...(payload as object) } as Row);
            return { data: { id }, error: null };
          },
        };
      },
    };
  }
  update(obj: Record<string, unknown>) {
    const self = this;
    return {
      async eq(col: string, val: unknown) {
        const r = self.rows.find((x) => x[col] === val);
        if (r) Object.assign(r, obj);
        return { error: null };
      },
    };
  }
  delete() {
    const self = this;
    return {
      async eq(col: string, val: unknown) {
        self.rows = self.rows.filter((x) => x[col] !== val);
        return { error: null };
      },
    };
  }
}

function mkAdmin(table: FakeNotificationLog) {
  return {
    from(name: string) {
      if (name !== "notification_log") throw new Error(`unexpected table ${name}`);
      return table;
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
}

let failures = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) console.log(`  PASS  ${name}`);
  else {
    failures++;
    console.log(`  FAIL  ${name}${detail ? " — " + detail : ""}`);
  }
}

async function main() {
  // 1) Double call within seconds → sends once.
  {
    const t = new FakeNotificationLog();
    const admin = mkAdmin(t);
    const opts = { jobType: "move" as const, jobUuid: "J1", status: "en_route", email: "A@B.com", event: "tracking_email" };
    let sends = 0;
    const r1 = await sendGuardedStageEmail(admin, opts, async () => { sends++; });
    const r2 = await sendGuardedStageEmail(admin, opts, async () => { sends++; });
    check("double call sends exactly once", sends === 1, `sends=${sends}`);
    check("first=sent, second=skipped", r1 === "sent" && r2 === "skipped", `r1=${r1} r2=${r2}`);
    check("one row persisted, status sent", t.rows.length === 1 && t.rows[0].status === "sent");
    // case-insensitive email so A@B.com and a@b.com don't double-send
    let s2 = 0;
    const r3 = await sendGuardedStageEmail(admin, { ...opts, email: "a@b.com" }, async () => { s2++; });
    check("same email different case still skipped", r3 === "skipped" && s2 === 0, `r3=${r3} s2=${s2}`);
  }

  // 2) Failed send then retry → sends once (reservation released on failure).
  {
    const t = new FakeNotificationLog();
    const admin = mkAdmin(t);
    const opts = { jobType: "move" as const, jobUuid: "J1", status: "arrived", email: "c@d.com", event: "tracking_email" };
    let good = 0;
    const f1 = await sendGuardedStageEmail(admin, opts, async () => { throw new Error("resend down"); });
    check("failed send returns 'failed'", f1 === "failed", `f1=${f1}`);
    check("reservation deleted after failure", t.rows.length === 0, `rows=${t.rows.length}`);
    const f2 = await sendGuardedStageEmail(admin, opts, async () => { good++; });
    check("retry after failure sends once", f2 === "sent" && good === 1, `f2=${f2} good=${good}`);
    check("one row persisted after retry, status sent", t.rows.length === 1 && t.rows[0].status === "sent");
  }

  // 3) A different stage still sends.
  {
    const t = new FakeNotificationLog();
    const admin = mkAdmin(t);
    const base = { jobType: "move" as const, jobUuid: "J2", email: "e@f.com", event: "tracking_email" };
    let c = 0;
    const a = await sendGuardedStageEmail(admin, { ...base, status: "en_route" }, async () => { c++; });
    const b = await sendGuardedStageEmail(admin, { ...base, status: "arrived_at_destination" }, async () => { c++; });
    check("two distinct stages both send", a === "sent" && b === "sent" && c === 2, `a=${a} b=${b} c=${c}`);
    check("two rows persisted", t.rows.length === 2);
  }

  console.log(failures === 0 ? "\nALL PASSED" : `\n${failures} CHECK(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}
main();
