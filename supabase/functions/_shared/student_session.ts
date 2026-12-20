// Shared by the student and tutor functions: database client, student token
// lookup, and the task clock (parts end on the server's time, not the browser's).

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { HttpError, sha256Hex } from "./http.ts";

export function serviceClient(): SupabaseClient {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not set");
  return createClient(url, key, { auth: { persistSession: false } });
}

export interface StudentContext {
  tokenHash: string;
  studentCode: string;
  session: Record<string, any>;
  token: Record<string, any>;
}

export async function resolveToken(db: SupabaseClient, token: unknown): Promise<StudentContext> {
  if (typeof token !== "string" || token.length < 20) throw new HttpError(401, "signed_out");
  const tokenHash = await sha256Hex(token);
  const { data: t } = await db.from("student_tokens").select("*").eq("token_hash", tokenHash).maybeSingle();
  if (!t || t.revoked_at) throw new HttpError(401, "signed_out");
  const { data: session } = await db.from("sessions").select("*").eq("session_id", t.session_id).single();
  if (!session || session.status !== "open") throw new HttpError(403, "session_closed");
  await db.from("student_tokens").update({ last_seen_at: new Date().toISOString() }).eq("token_hash", tokenHash);
  return { tokenHash, studentCode: t.student_code, session, token: t };
}

export const GRACE_SECONDS = 20;

export type Phase = "notice" | "part1" | "part2" | "submitted";

/** Brings an attempt up to date with the clock: a part whose time is over is submitted by the timer. */
export async function advanceAttempt(db: SupabaseClient, attempt: Record<string, any>, form: Record<string, any>) {
  const now = Date.now();
  const updates: Record<string, unknown> = {};
  const p1End = attempt.part1_started_at
    ? new Date(attempt.part1_started_at).getTime() + form.part1_minutes * 60000
    : null;
  if (p1End && !attempt.part1_submitted_at && now > p1End + GRACE_SECONDS * 1000) {
    updates.part1_submitted_at = new Date(p1End).toISOString();
    updates.part1_submit_type = "timer";
    updates.part2_started_at = new Date(p1End).toISOString();
  }
  const p2Start = (updates.part2_started_at as string) ?? attempt.part2_started_at;
  const p2End = p2Start ? new Date(p2Start).getTime() + form.part2_minutes * 60000 : null;
  if (p2End && !attempt.part2_submitted_at && now > p2End + GRACE_SECONDS * 1000) {
    updates.part2_submitted_at = new Date(p2End).toISOString();
    updates.part2_submit_type = "timer";
  }
  if (Object.keys(updates).length) {
    const { data } = await db.from("attempts").update(updates).eq("attempt_id", attempt.attempt_id).select().single();
    attempt = data ?? { ...attempt, ...updates };
  }
  let phase: Phase;
  let secondsLeft = 0;
  if (!attempt.part1_started_at) phase = "notice";
  else if (!attempt.part1_submitted_at) {
    phase = "part1";
    secondsLeft = Math.max(0, Math.round((p1End! - now) / 1000));
  } else if (!attempt.part2_submitted_at) {
    phase = "part2";
    const end = new Date(attempt.part2_started_at).getTime() + form.part2_minutes * 60000;
    secondsLeft = Math.max(0, Math.round((end - now) / 1000));
  } else phase = "submitted";
  return { attempt, phase, secondsLeft };
}

/** Items of one part of a form, without keys, rubrics or model answers. */
export function publicItem(i: Record<string, any>) {
  return { item_id: i.item_id, number: i.number, type: i.type, stem: i.stem, options: i.options };
}
