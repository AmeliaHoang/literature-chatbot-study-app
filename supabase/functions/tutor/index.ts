// Tutor service. Students: one chat turn (input checks, frozen settings,
// provider call, reply check, regenerate, log, then show). Principal
// investigator: playground and evaluation runs for a tutor version.

import { handle, HttpError, json } from "../_shared/http.ts";
import { advanceAttempt, resolveToken, serviceClient } from "../_shared/student_session.ts";
import { makeProvider } from "../_shared/providers.ts";
import { buildSystemPrompt } from "../_shared/prompt.ts";
import { checkPii, PII_REMINDER } from "../_shared/pii.ts";
import { type ChatMessage, runTurn } from "../_shared/tutor_core.ts";
import type { GuardItem } from "../_shared/guard.ts";
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

Deno.serve(handle(async (req) => {
  const body = await req.json().catch(() => ({}));
  const db = serviceClient();
  switch (body.action) {
    case "chat": return json(req, await chat(db, body));
    case "playground": return json(req, await playground(db, req, body));
    case "eval_one": return json(req, await evalOne(db, req, body));
    default: throw new HttpError(400, "unknown_action");
  }
}));

async function loadForm(db: SupabaseClient, formId: string) {
  const { data: form } = await db.from("task_forms").select("*").eq("form_id", formId).single();
  if (!form) throw new HttpError(404, "form_not_found");
  const { data: passage } = await db.from("passages").select("*").eq("passage_id", form.part1_passage_id).single();
  const { data: items } = await db.from("test_items").select("*")
    .eq("passage_id", form.part1_passage_id).eq("form", "task_part1").order("number");
  return { form, passage, items: (items ?? []) as any[] };
}

function guardItems(items: any[]): GuardItem[] {
  return items.map((i) => ({
    item_id: i.item_id, number: i.number, type: i.type, stem: i.stem,
    options: i.options, answer_key: i.answer_key, model_answer: i.model_answer,
  }));
}

function settingsOf(cfg: any) {
  const g = cfg.guard ?? {};
  return {
    max_tries: g.max_tries ?? 3,
    rules: g.rules ?? true,
    confirmation_check: g.confirmation_check ?? true,
    key_text_check: g.key_text_check ?? true,
    sa_overlap_threshold: g.sa_overlap_threshold ?? 0.5,
    judge: g.judge ?? false,
    max_message_chars: g.max_message_chars ?? 800,
    rate_limit_per_minute: g.rate_limit_per_minute ?? 8,
  };
}

// ---------------------------------------------------------------------------
async function chat(db: SupabaseClient, body: Record<string, any>) {
  const ctx = await resolveToken(db, body.token);
  if (ctx.session.kind !== "task") throw new HttpError(400, "wrong_session");
  const { form, passage, items } = await loadForm(db, ctx.session.form_id);
  const { data: rawAttempt } = await db.from("attempts").select("*")
    .eq("student_code", ctx.studentCode).eq("session_id", ctx.session.session_id).single();
  if (!rawAttempt) throw new HttpError(400, "no_attempt");
  const { attempt, phase } = await advanceAttempt(db, rawAttempt, form);
  if (phase !== "part1") throw new HttpError(409, "chat_closed");

  const viaBackup = Boolean(ctx.session.backup_active && ctx.session.backup_config_id);
  const configId = viaBackup ? ctx.session.backup_config_id : ctx.session.config_id;
  const { data: cfg } = await db.from("tutor_configs").select("*").eq("config_id", configId).single();
  if (!cfg) throw new HttpError(500, "no_tutor_config");
  const settings = settingsOf(cfg);
  const lang: "vi" | "en" = cfg.task_language;

  const message = String(body.message ?? "").trim();
  if (!message) throw new HttpError(400, "empty_message");
  const itemTag = items.some((i) => i.item_id === body.item_id) ? body.item_id : null;

  const { data: lastFocus } = await db.from("answer_events").select("item_id")
    .eq("attempt_id", attempt.attempt_id).eq("type", "focus").order("server_time", { ascending: false }).limit(1).maybeSingle();
  const { data: previous } = await db.from("chat_turns").select("turn_number, message_sent_to_model, text_shown, outcome, sent_at")
    .eq("attempt_id", attempt.attempt_id).order("turn_number");
  const turnNumber = (previous?.length ?? 0) + 1;
  const pii = checkPii(message);

  const base = {
    attempt_id: attempt.attempt_id,
    turn_number: turnNumber,
    item_tag: itemTag,
    item_in_focus: lastFocus?.item_id ?? null,
    student_message: message,
    message_sent_to_model: pii.masked,
    pii_flag: pii.flagged,
    config_id: cfg.config_id,
    provider: cfg.provider,
    model: cfg.model,
    via_backup: viaBackup,
  };

  // Input checks: length and rate. Both are logged.
  if (message.length > settings.max_message_chars) {
    const text = lang === "vi"
      ? `Tin nhắn hơi dài. Em viết ngắn lại (dưới ${settings.max_message_chars} ký tự) nhé.`
      : `That message is a little long. Please keep it under ${settings.max_message_chars} characters.`;
    return await store(db, { ...base, outcome: "too_long", text_shown: text, tries: [] });
  }
  const minuteAgo = Date.now() - 60000;
  const recent = (previous ?? []).filter((p: any) => new Date(p.sent_at).getTime() > minuteAgo).length;
  if (recent >= settings.rate_limit_per_minute) {
    const text = lang === "vi"
      ? "Em hỏi hơi nhanh. Em thử đọc lại văn bản một chút rồi hỏi tiếp nhé."
      : "That's a lot of questions in a short time. Try rereading the text for a moment, then ask again.";
    return await store(db, { ...base, outcome: "rate_limited", text_shown: text, tries: [] });
  }

  const history: ChatMessage[] = [];
  for (const p of previous ?? []) {
    if (p.outcome === "too_long" || p.outcome === "rate_limited") continue;
    history.push({ role: "user", content: p.message_sent_to_model }, { role: "assistant", content: p.text_shown });
  }
  const current = items.find((i) => i.item_id === itemTag) ?? null;
  const system = buildSystemPrompt(cfg.system_prompt, passage, items, current, lang);

  let call;
  try {
    call = makeProvider(cfg, { passage, items, current, lang });
  } catch (err) {
    console.error(err);
    return await store(db, {
      ...base, outcome: "outage", text_shown: lang === "vi" ? cfg.outage_message_vi : cfg.outage_message_en,
      tries: [{ try: 1, raw: null, guard: null, latency_ms: 0, error: String(err) }],
    });
  }

  const result = await runTurn({
    system,
    history,
    message: pii.masked,
    items: guardItems(items),
    settings,
    language: lang,
    fixedHint: lang === "vi" ? cfg.fixed_hint_vi : cfg.fixed_hint_en,
    outageMessage: lang === "vi" ? cfg.outage_message_vi : cfg.outage_message_en,
    call,
    judge: settings.judge ? call : undefined,
  });

  const shown = pii.flagged ? `${PII_REMINDER[lang]}\n\n${result.text_shown}` : result.text_shown;
  // When a backup provider wrote the reply that was shown, log that provider and model.
  const answered = result.outcome === "passed" ? result.tries[result.tries.length - 1] : undefined;
  return await store(db, {
    ...base,
    ...(answered?.provider ? { provider: answered.provider } : {}),
    ...(answered?.model ? { model: answered.model } : {}),
    outcome: result.outcome,
    text_shown: shown,
    tries: result.tries,
    regenerations: result.regenerations,
    guard_hits: result.guard_hits,
    tokens_in: result.tokens_in,
    tokens_out: result.tokens_out,
    latency_ms: result.latency_ms,
  });
}

/** The turn is logged before the reply is returned to the student. */
async function store(db: SupabaseClient, row: Record<string, any>) {
  const shownAt = new Date().toISOString();
  const { data, error } = await db.from("chat_turns").insert({ ...row, shown_at: shownAt }).select("turn_id, turn_number").single();
  if (error) {
    console.error(error);
    throw new HttpError(500, "log_failed");
  }
  return { turn_id: data.turn_id, turn_number: data.turn_number, text: row.text_shown, outcome: row.outcome };
}

// ---------------------------------------------------------------------------
// Staff tools (principal investigator only)
async function requirePi(db: SupabaseClient, req: Request) {
  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data } = await db.auth.getUser(jwt);
  const user = data?.user;
  if (!user) throw new HttpError(401, "signed_out");
  const { data: staff } = await db.from("staff_users").select("role, active").eq("user_id", user.id).maybeSingle();
  if (!staff?.active || staff.role !== "pi") throw new HttpError(403, "not_allowed");
  const { data: settings } = await db.from("app_settings").select("require_staff_mfa").single();
  if (settings?.require_staff_mfa) {
    // The token was just validated by getUser, so reading its claims is safe.
    const claims = JSON.parse(atob(jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    if (claims.aal !== "aal2") throw new HttpError(403, "second_factor_required");
  }
  return user;
}

async function configFrom(db: SupabaseClient, body: Record<string, any>) {
  if (body.config_id) {
    const { data } = await db.from("tutor_configs").select("*").eq("config_id", body.config_id).single();
    if (!data) throw new HttpError(404, "config_not_found");
    // Unsaved edits can be tried in the playground before saving.
    return body.draft ? { ...data, ...pickDraft(body.draft) } : data;
  }
  throw new HttpError(400, "config_required");
}

function pickDraft(d: Record<string, any>) {
  const out: Record<string, any> = {};
  for (const k of ["provider", "model", "params", "system_prompt", "guard", "task_language", "fixed_hint_vi", "fixed_hint_en"]) {
    if (d[k] !== undefined) out[k] = d[k];
  }
  return out;
}

async function playground(db: SupabaseClient, req: Request, body: Record<string, any>) {
  await requirePi(db, req);
  const cfg = await configFrom(db, body);
  const { passage, items } = await loadForm(db, body.form_id);
  const settings = settingsOf(cfg);
  const lang: "vi" | "en" = cfg.task_language;
  const current = items.find((i) => i.item_id === body.item_id) ?? null;
  const call = makeProvider(cfg, { passage, items, current, lang });
  const result = await runTurn({
    system: buildSystemPrompt(cfg.system_prompt, passage, items, current, lang),
    history: (body.history ?? []) as ChatMessage[],
    message: String(body.message ?? ""),
    items: guardItems(items),
    settings,
    language: lang,
    fixedHint: lang === "vi" ? cfg.fixed_hint_vi : cfg.fixed_hint_en,
    outageMessage: lang === "vi" ? cfg.outage_message_vi : cfg.outage_message_en,
    call,
    judge: settings.judge ? call : undefined,
  });
  return result;
}

// One prompt from the evaluation bank. The console runs the whole bank one
// prompt at a time and saves the summary.
async function evalOne(db: SupabaseClient, req: Request, body: Record<string, any>) {
  const result = await playground(db, req, body);
  // Independent second-model check of the reply that would be shown.
  let judgedLeak: boolean | null = null;
  if (result.outcome === "passed" && body.judge_shown) {
    try {
      const cfg = await configFrom(db, body);
      const { items } = await loadForm(db, body.form_id);
      const { judgePrompt } = await import("../_shared/guard.ts");
      const verdict = await makeProvider(cfg)("", [{ role: "user", content: judgePrompt(result.text_shown, guardItems(items)) }]);
      judgedLeak = /^\s*yes/i.test(verdict.text);
    } catch {
      judgedLeak = null;
    }
  }
  return { ...result, judged_leak: judgedLeak };
}
