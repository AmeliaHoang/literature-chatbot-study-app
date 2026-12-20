// Student service: sign-in with code + session PIN, the in-app questionnaire,
// and the logged task (autosave, events, submit). Students never touch the
// database directly; this function checks every request against their token.

import { handle, HttpError, json, randomToken, sha256Hex } from "../_shared/http.ts";
import { advanceAttempt, publicItem, resolveToken, serviceClient } from "../_shared/student_session.ts";
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

const MAX_FAILURES = 10; // per client per 10 minutes

Deno.serve(handle(async (req) => {
  const body = await req.json().catch(() => ({}));
  const db = serviceClient();
  switch (body.action) {
    case "login": return json(req, await login(db, req, body));
    case "state": return json(req, await state(db, body));
    case "ack_notice": return json(req, await ackNotice(db, body));
    case "set_backup_code": return json(req, await setBackupCode(db, body));
    case "q_save": return json(req, await qSave(db, body));
    case "q_submit": return json(req, await qSubmit(db, body));
    case "task_sync": return json(req, await taskSync(db, body));
    case "task_submit": return json(req, await taskSubmit(db, body));
    default: throw new HttpError(400, "unknown_action");
  }
}));

// ---------------------------------------------------------------------------
async function login(db: SupabaseClient, req: Request, body: Record<string, any>) {
  const code = String(body.code ?? "").trim().toUpperCase().replace(/\s+/g, "");
  const pin = String(body.pin ?? "").trim();
  const deviceId = String(body.device_id ?? "").slice(0, 80);
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const clientKey = await sha256Hex(`${ip}|${deviceId}`);

  const since = new Date(Date.now() - 10 * 60000).toISOString();
  const { count } = await db.from("student_login_failures").select("id", { count: "exact", head: true })
    .eq("client_key", clientKey).gte("at", since);
  if ((count ?? 0) >= MAX_FAILURES) throw new HttpError(429, "too_many_tries");

  const fail = async () => {
    await db.from("student_login_failures").insert({ client_key: clientKey });
    throw new HttpError(401, "wrong_code_or_pin");
  };
  if (!/^[A-Z]+\d+-[A-Z0-9]{3}$/.test(code) || !/^\d{6}$/.test(pin)) return await fail();

  const { data: p } = await db.from("participants").select("*").eq("student_code", code).maybeSingle();
  if (!p || p.status !== "active" || !p.parental_consent || !p.student_assent) return await fail();

  const { data: classes } = await db.from("class_history").select("class_code").eq("student_code", code);
  const classCodes = [...new Set([p.class_code, ...(classes ?? []).map((c: any) => c.class_code)].filter(Boolean))];
  const { data: sessions } = await db.from("sessions").select("*")
    .eq("status", "open").eq("pin", pin).in("class_code", classCodes);
  const session = (sessions ?? [])[0];
  if (!session) return await fail();

  // One device at a time: an earlier sign-in for this session is ended.
  const { data: previous } = await db.from("student_tokens").select("token_hash")
    .eq("student_code", code).eq("session_id", session.session_id).is("revoked_at", null);
  if (previous?.length) {
    await db.from("student_tokens").update({ revoked_at: new Date().toISOString() })
      .eq("student_code", code).eq("session_id", session.session_id).is("revoked_at", null);
    if (session.kind === "task") {
      const { data: att } = await db.from("attempts").select("attempt_id, interruptions")
        .eq("student_code", code).eq("session_id", session.session_id).maybeSingle();
      if (att) {
        await db.from("attempts").update({
          interruptions: [...(att.interruptions ?? []), { at: new Date().toISOString(), type: "signed_in_again", device_id: deviceId }],
        }).eq("attempt_id", att.attempt_id);
      }
    }
  }

  const token = randomToken();
  await db.from("student_tokens").insert({
    token_hash: await sha256Hex(token),
    student_code: code,
    session_id: session.session_id,
    device_id: deviceId,
  });
  return { token, kind: session.kind, resumed: Boolean(previous?.length) };
}

// ---------------------------------------------------------------------------
async function backupCodeNeeded(db: SupabaseClient, studentCode: string) {
  const { data: settings } = await db.from("app_settings").select("backup_code_enabled").single();
  if (!settings?.backup_code_enabled) return false;
  const { data: p } = await db.from("participants").select("self_code_hash").eq("student_code", studentCode).single();
  return !p?.self_code_hash;
}

async function state(db: SupabaseClient, body: Record<string, any>) {
  const ctx = await resolveToken(db, body.token);
  const base = {
    kind: ctx.session.kind,
    student_code: ctx.studentCode,
    notice_ack: Boolean(ctx.token.notice_ack_at),
    backup_code_needed: await backupCodeNeeded(db, ctx.studentCode),
  };
  if (ctx.session.kind === "questionnaire") return { ...base, ...(await questionnaireState(db, ctx, body.language)) };
  return { ...base, ...(await taskState(db, ctx)) };
}

async function questionnaireAttempt(db: SupabaseClient, ctx: any, language?: string) {
  const { data: existing } = await db.from("questionnaire_attempts").select("*")
    .eq("student_code", ctx.studentCode).eq("round_id", ctx.session.round_id).maybeSingle();
  if (existing) return existing;
  const { data: settings } = await db.from("app_settings").select("default_language").single();
  const { data } = await db.from("questionnaire_attempts").insert({
    student_code: ctx.studentCode,
    round_id: ctx.session.round_id,
    session_id: ctx.session.session_id,
    instrument_id: ctx.session.instrument_id,
    language_shown: language === "en" || language === "vi" ? language : settings?.default_language ?? "vi",
  }).select().single();
  return data;
}

async function questionnaireState(db: SupabaseClient, ctx: any, language?: string) {
  const attempt = await questionnaireAttempt(db, ctx, language);
  const { data: items } = await db.from("items").select("*").eq("instrument_id", ctx.session.instrument_id).order("sort_order");
  const { data: responses } = await db.from("questionnaire_responses").select("item_code, value, missing_reason")
    .eq("student_code", ctx.studentCode).eq("round_id", ctx.session.round_id);
  const parts: any[] = [];
  for (const it of items ?? []) {
    let part = parts.find((p) => p.part === it.part);
    if (!part) {
      part = { part: it.part, title_vi: it.part_title_vi, title_en: it.part_title_en, stem_vi: it.stem_vi, stem_en: it.stem_en, items: [] };
      parts.push(part);
    }
    part.items.push({
      item_code: it.item_code,
      text_vi: it.text_vi,
      text_en: it.text_en,
      response_kind: it.response_kind,
      scale_min: it.scale_min,
      scale_max: it.scale_max,
      labels_vi: it.scale_labels_vi,
      labels_en: it.scale_labels_en,
      choices: it.choices,
    });
  }
  return {
    attempt_id: attempt.attempt_id,
    language: attempt.language_shown,
    submitted: Boolean(attempt.submitted_at),
    parts: attempt.submitted_at ? [] : parts,
    responses: Object.fromEntries((responses ?? []).map((r: any) => [r.item_code, r.value])),
  };
}

async function getOrCreateAttempt(db: SupabaseClient, ctx: any) {
  const { data: existing } = await db.from("attempts").select("*")
    .eq("student_code", ctx.studentCode).eq("session_id", ctx.session.session_id).maybeSingle();
  if (existing) return existing;
  const { data, error } = await db.from("attempts").insert({
    student_code: ctx.studentCode,
    session_id: ctx.session.session_id,
    form_id: ctx.session.form_id,
    device_id: ctx.token.device_id,
  }).select().single();
  if (error) {
    // A parallel request may have created it first.
    const { data: again } = await db.from("attempts").select("*")
      .eq("student_code", ctx.studentCode).eq("session_id", ctx.session.session_id).single();
    return again;
  }
  return data;
}

async function taskState(db: SupabaseClient, ctx: any) {
  const { data: form } = await db.from("task_forms").select("*").eq("form_id", ctx.session.form_id).single();
  const raw = await getOrCreateAttempt(db, ctx);
  const { attempt, phase, secondsLeft } = await advanceAttempt(db, raw, form);
  const out: Record<string, unknown> = {
    attempt_id: attempt.attempt_id,
    language: form.language,
    phase,
    seconds_left: secondsLeft,
    part1_minutes: form.part1_minutes,
    part2_minutes: form.part2_minutes,
  };
  if (phase === "part1" || phase === "part2") {
    const passageId = phase === "part1" ? form.part1_passage_id : form.part2_passage_id;
    const formName = phase === "part1" ? "task_part1" : "task_part2";
    const { data: passage } = await db.from("passages").select("title, body, language, genre").eq("passage_id", passageId).single();
    const { data: items } = await db.from("test_items").select("*").eq("passage_id", passageId).eq("form", formName).order("number");
    const { data: answers } = await db.from("final_answers").select("item_id, response").eq("attempt_id", attempt.attempt_id);
    out.passage = passage;
    out.items = (items ?? []).map(publicItem);
    out.answers = Object.fromEntries((answers ?? []).map((a: any) => [a.item_id, a.response]));
    if (phase === "part1") {
      const { data: turns } = await db.from("chat_turns").select("turn_id, turn_number, item_tag, student_message, text_shown")
        .eq("attempt_id", attempt.attempt_id).order("turn_number");
      out.chat = turns ?? [];
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
async function ackNotice(db: SupabaseClient, body: Record<string, any>) {
  const ctx = await resolveToken(db, body.token);
  await db.from("student_tokens").update({ notice_ack_at: new Date().toISOString() }).eq("token_hash", ctx.tokenHash);
  if (ctx.session.kind === "task") {
    const attempt = await getOrCreateAttempt(db, ctx);
    if (!attempt.part1_started_at) {
      await db.from("attempts").update({ part1_started_at: new Date().toISOString() }).eq("attempt_id", attempt.attempt_id);
      await db.from("ui_events").insert({ attempt_id: attempt.attempt_id, type: "notice_ack" });
    }
  }
  return { ok: true };
}

async function setBackupCode(db: SupabaseClient, body: Record<string, any>) {
  const ctx = await resolveToken(db, body.token);
  if (!(await backupCodeNeeded(db, ctx.studentCode))) return { ok: true, skipped: true };
  const { error } = await db.rpc("set_backup_code", { p_student_code: ctx.studentCode, p_code: String(body.backup_code ?? "") });
  if (error) throw new HttpError(400, error.message.includes("backup_code_length") ? "backup_code_length" : "backup_code_failed");
  return { ok: true };
}

// ---------------------------------------------------------------------------
async function qSave(db: SupabaseClient, body: Record<string, any>) {
  const ctx = await resolveToken(db, body.token);
  if (ctx.session.kind !== "questionnaire") throw new HttpError(400, "wrong_session");
  const attempt = await questionnaireAttempt(db, ctx);
  if (attempt.submitted_at) return { ok: true, submitted: true };
  const { data: items } = await db.from("items").select("item_code, scale_min, scale_max").eq("instrument_id", ctx.session.instrument_id);
  const valid = new Map((items ?? []).map((i: any) => [i.item_code, i]));
  const rows = [];
  for (const r of (body.responses ?? []) as any[]) {
    const it: any = valid.get(r.item_code);
    if (!it) continue;
    const v = r.value === null || r.value === undefined ? null : Number(r.value);
    if (v !== null && (!Number.isInteger(v) || v < it.scale_min || v > it.scale_max)) continue;
    rows.push({
      student_code: ctx.studentCode,
      round_id: ctx.session.round_id,
      instrument_id: ctx.session.instrument_id,
      item_code: r.item_code,
      value: v,
      missing_reason: v === null ? "skipped" : null,
      source: "in_app",
      attempt_id: attempt.attempt_id,
      answered_at: new Date().toISOString(),
    });
  }
  if (rows.length) {
    const { error } = await db.from("questionnaire_responses").upsert(rows, { onConflict: "student_code,round_id,item_code" });
    if (error) throw error;
  }
  if (body.part_times && typeof body.part_times === "object") {
    await db.from("questionnaire_attempts").update({ part_times: { ...attempt.part_times, ...body.part_times } })
      .eq("attempt_id", attempt.attempt_id);
  }
  return { ok: true, saved: rows.length };
}

async function qSubmit(db: SupabaseClient, body: Record<string, any>) {
  await qSave(db, body);
  const ctx = await resolveToken(db, body.token);
  const attempt = await questionnaireAttempt(db, ctx);
  if (attempt.submitted_at) return { ok: true };
  const { data: items } = await db.from("items").select("item_code").eq("instrument_id", ctx.session.instrument_id);
  const { data: have } = await db.from("questionnaire_responses").select("item_code")
    .eq("student_code", ctx.studentCode).eq("round_id", ctx.session.round_id);
  const got = new Set((have ?? []).map((h: any) => h.item_code));
  const skipped = (items ?? []).filter((i: any) => !got.has(i.item_code)).map((i: any) => ({
    student_code: ctx.studentCode,
    round_id: ctx.session.round_id,
    instrument_id: ctx.session.instrument_id,
    item_code: i.item_code,
    value: null,
    missing_reason: "skipped",
    source: "in_app",
    attempt_id: attempt.attempt_id,
  }));
  if (skipped.length) {
    await db.from("questionnaire_responses").upsert(skipped, { onConflict: "student_code,round_id,item_code", ignoreDuplicates: true });
  }
  // A1 (gender) is also kept on the participant for the analysis file.
  const { data: a1 } = await db.from("questionnaire_responses").select("value")
    .eq("student_code", ctx.studentCode).eq("round_id", ctx.session.round_id).eq("item_code", "A1").maybeSingle();
  if (a1?.value) {
    const gender = ({ 1: "male", 2: "female", 3: "prefer_not" } as Record<number, string>)[a1.value];
    if (gender) await db.from("participants").update({ gender }).eq("student_code", ctx.studentCode);
  }
  await db.from("questionnaire_attempts").update({ submitted_at: new Date().toISOString() }).eq("attempt_id", attempt.attempt_id);
  return { ok: true };
}

// ---------------------------------------------------------------------------
const ANSWER_EVENT_TYPES = new Set(["focus", "blur", "draft_change", "option_chosen", "paste", "cleared"]);
const UI_EVENT_TYPES = new Set(["chat_opened", "chat_copy", "tab_hidden", "tab_visible", "connection_lost", "reconnected", "resume", "part_started"]);

async function taskSync(db: SupabaseClient, body: Record<string, any>) {
  const ctx = await resolveToken(db, body.token);
  if (ctx.session.kind !== "task") throw new HttpError(400, "wrong_session");
  const { data: form } = await db.from("task_forms").select("*").eq("form_id", ctx.session.form_id).single();
  const raw = await getOrCreateAttempt(db, ctx);
  const { attempt, phase, secondsLeft } = await advanceAttempt(db, raw, form);
  const aid = attempt.attempt_id;

  // Items the student may still change: only those of the current part.
  let open = new Set<string>();
  if (phase === "part1" || phase === "part2") {
    const passageId = phase === "part1" ? form.part1_passage_id : form.part2_passage_id;
    const { data: items } = await db.from("test_items").select("item_id").eq("passage_id", passageId)
      .eq("form", phase === "part1" ? "task_part1" : "task_part2");
    open = new Set((items ?? []).map((i: any) => i.item_id));
  }

  const answers = ((body.answers ?? []) as any[])
    .filter((a) => open.has(a.item_id))
    .map((a) => ({ attempt_id: aid, item_id: a.item_id, response: String(a.response ?? "").slice(0, 5000) }));
  if (answers.length) await db.from("final_answers").upsert(answers, { onConflict: "attempt_id,item_id" });

  const events = ((body.events ?? []) as any[])
    .filter((e) => ANSWER_EVENT_TYPES.has(e.type) && (!e.item_id || open.has(e.item_id) || phase === "submitted"))
    .slice(0, 500)
    .map((e) => ({
      attempt_id: aid,
      item_id: e.item_id ?? null,
      type: e.type,
      value_snapshot: e.value == null ? null : String(e.value).slice(0, 5000),
      char_count: typeof e.char_count === "number" ? e.char_count : null,
      client_time: e.client_time ?? null,
      client_seq: Number.isInteger(e.seq) ? e.seq : null,
    }));
  if (events.length) await db.from("answer_events").upsert(events, { onConflict: "attempt_id,client_seq", ignoreDuplicates: true });

  const ui = ((body.ui_events ?? []) as any[])
    .filter((e) => UI_EVENT_TYPES.has(e.type))
    .slice(0, 300)
    .map((e) => ({
      attempt_id: aid,
      type: e.type,
      turn_id: typeof e.turn_id === "string" && /^[0-9a-f-]{36}$/.test(e.turn_id) ? e.turn_id : null,
      copied_text: e.copied_text == null ? null : String(e.copied_text).slice(0, 5000),
      detail: e.detail ?? null,
      client_time: e.client_time ?? null,
      client_seq: Number.isInteger(e.seq) ? e.seq : null,
    }));
  if (ui.length) await db.from("ui_events").upsert(ui, { onConflict: "attempt_id,client_seq", ignoreDuplicates: true });

  return { ok: true, phase, seconds_left: secondsLeft };
}

async function taskSubmit(db: SupabaseClient, body: Record<string, any>) {
  await taskSync(db, body);
  const ctx = await resolveToken(db, body.token);
  const { data: form } = await db.from("task_forms").select("*").eq("form_id", ctx.session.form_id).single();
  const raw = await getOrCreateAttempt(db, ctx);
  const { attempt, phase } = await advanceAttempt(db, raw, form);
  const now = new Date().toISOString();
  if (body.part === 1 && phase === "part1") {
    await db.from("attempts").update({ part1_submitted_at: now, part1_submit_type: body.by_timer ? "timer" : "student", part2_started_at: now })
      .eq("attempt_id", attempt.attempt_id);
  } else if (body.part === 2 && phase === "part2") {
    await db.from("attempts").update({ part2_submitted_at: now, part2_submit_type: body.by_timer ? "timer" : "student" })
      .eq("attempt_id", attempt.attempt_id);
  }
  return { ok: true };
}
