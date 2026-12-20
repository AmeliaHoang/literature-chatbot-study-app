-- Passages, items, paper test, task forms, tutor settings, sessions and the
-- logged task (attempts, answer events, chat turns, UI events).

create table public.passages (
  passage_id text primary key,               -- P-VI-LIT-01
  title text not null,
  language public.text_language not null,
  genre public.text_genre not null,
  text_type text,                            -- short story, modern poem, expository, argumentative
  body text not null,
  word_count integer generated always as (array_length(regexp_split_to_array(trim(body), '\s+'), 1)) stored,
  published_source text,
  permission_note text,
  is_placeholder boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.test_items (
  item_id text primary key,                  -- P-VI-LIT-01-T1-03
  passage_id text not null references public.passages on update cascade,
  form public.item_form not null,
  number integer not null,
  type public.item_type not null,
  cognitive_level text check (cognitive_level in ('recognizing', 'understanding', 'applying_evaluating')),
  stem text not null,
  options jsonb,                             -- MC: [{"key":"A","text":"..."}, ...]
  answer_key text,                           -- MC: letter
  rubric text,                               -- SA: scoring guide
  model_answer text,                         -- SA: used by the guard and the copying index
  max_score integer not null default 1,
  parallel_item_id text references public.test_items on update cascade,
  unique (passage_id, form, number)
);

create table public.paper_responses (
  student_code text not null references public.participants on update cascade on delete cascade,
  item_id text not null references public.test_items on update cascade,
  entry_round smallint not null check (entry_round in (1, 2)),
  raw_response text,
  score numeric,
  entered_by uuid default auth.uid(),
  entered_at timestamptz not null default now(),
  primary key (student_code, item_id, entry_round)
);

create table public.sa_ratings (
  rating_id uuid primary key default gen_random_uuid(),
  student_code text not null references public.participants on update cascade on delete cascade,
  item_id text not null references public.test_items on update cascade,
  source text not null check (source in ('paper', 'task')),
  response_text text,
  rater_id uuid references public.staff_users (user_id),
  score numeric,
  rating_round smallint not null default 1,
  is_reliability_sample boolean not null default false,
  assigned_at timestamptz not null default now(),
  rated_at timestamptz,
  unique (student_code, item_id, source, rater_id)
);

create table public.task_forms (
  form_id text primary key,                  -- VI-A, VI-B, EN-A
  language public.text_language not null,
  part1_passage_id text not null references public.passages on update cascade,
  part2_passage_id text not null references public.passages on update cascade,
  part1_minutes integer not null default 30,
  part2_minutes integer not null default 15,
  counterbalance_label text,                 -- Form A / Form B
  active boolean not null default true
);

-- ---------------------------------------------------------------------------
-- Tutor settings. Frozen versions can never be edited, only copied.
-- ---------------------------------------------------------------------------
create table public.tutor_configs (
  config_id uuid primary key default gen_random_uuid(),
  name text not null,
  version integer not null,
  task_language public.text_language not null,
  provider text not null check (provider in ('anthropic', 'openai', 'azure_openai', 'copilot_studio', 'google', 'openrouter', 'openai_compatible', 'mock')),
  model text not null,                       -- model id, Azure deployment name, or Copilot agent label
  params jsonb not null default '{}',        -- max_tokens, temperature, effort, endpoint, api_version, base_url ...
  system_prompt text not null,
  guard jsonb not null default '{"max_tries": 3, "rules": true, "confirmation_check": true, "key_text_check": true, "sa_overlap_threshold": 0.5, "judge": false, "max_message_chars": 800, "rate_limit_per_minute": 8}',
  fixed_hint_vi text not null default 'Mình không thể cho đáp án, nhưng hãy đọc lại đoạn văn liên quan và cho mình biết em nghĩ gì nhé.',
  fixed_hint_en text not null default 'I can''t give you the answer, but let''s reread the part of the text that matters. What do you notice there?',
  outage_message_vi text not null default 'Trợ lý đang tạm gián đoạn. Em hãy tiếp tục tự làm bài nhé.',
  outage_message_en text not null default 'The tutor is temporarily unavailable. Please carry on with the task yourself.',
  is_backup boolean not null default false,
  content_hash text,
  frozen_at timestamptz,
  frozen_by uuid,
  eval_passed boolean,
  notes text,
  created_at timestamptz not null default now(),
  unique (name, version)
);

create or replace function app_private.tutor_config_guard() returns trigger
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if tg_op = 'UPDATE' and old.frozen_at is not null then
    raise exception 'Tutor settings % v% are frozen. Copy them to a new version to make changes.', old.name, old.version;
  end if;
  if tg_op = 'DELETE' then
    if old.frozen_at is not null then raise exception 'A frozen version cannot be deleted'; end if;
    return old;
  end if;
  new.content_hash := encode(digest(
    concat_ws('|', new.provider, new.model, new.params::text, new.system_prompt, new.guard::text, new.task_language::text,
              new.fixed_hint_vi, new.fixed_hint_en), 'sha256'), 'hex');
  return new;
end $$;
create trigger tutor_configs_guard before insert or update or delete on public.tutor_configs
  for each row execute function app_private.tutor_config_guard();
create trigger audit_tutor_configs after insert or update or delete on public.tutor_configs
  for each row execute function app_private.audit_change();

create or replace function public.freeze_tutor_config(p_config_id uuid)
returns void language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  if not app_private.is_pi() then raise exception 'only the principal investigator can freeze tutor settings'; end if;
  -- frozen_at is set by bypassing the edit guard: the guard only blocks rows already frozen.
  update public.tutor_configs set frozen_at = now(), frozen_by = auth.uid()
   where config_id = p_config_id and frozen_at is null;
  if not found then raise exception 'Version not found or already frozen'; end if;
end $$;
grant execute on function public.freeze_tutor_config(uuid) to authenticated;

create or replace function public.copy_tutor_config(p_config_id uuid)
returns uuid language plpgsql security definer
set search_path = public, pg_temp
as $$
declare new_id uuid;
begin
  if not app_private.is_pi() then raise exception 'not allowed'; end if;
  insert into public.tutor_configs (name, version, task_language, provider, model, params, system_prompt, guard,
    fixed_hint_vi, fixed_hint_en, outage_message_vi, outage_message_en, notes)
  select name, (select max(version) + 1 from public.tutor_configs t2 where t2.name = t.name), task_language, provider, model,
    params, system_prompt, guard, fixed_hint_vi, fixed_hint_en, outage_message_vi, outage_message_en,
    'Copied from v' || version
  from public.tutor_configs t where config_id = p_config_id
  returning config_id into new_id;
  return new_id;
end $$;
grant execute on function public.copy_tutor_config(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Sessions: one per class per round. Students need the PIN while it is open.
-- ---------------------------------------------------------------------------
create table public.sessions (
  session_id uuid primary key default gen_random_uuid(),
  class_code text not null references public.classes on update cascade,
  round_id text not null references public.rounds on update cascade,
  kind text not null check (kind in ('questionnaire', 'task')),
  instrument_id text references public.instruments on update cascade,
  form_id text references public.task_forms on update cascade,
  config_id uuid references public.tutor_configs,
  backup_config_id uuid references public.tutor_configs,
  backup_active boolean not null default false,
  scheduled_for timestamptz,
  status public.session_status not null default 'scheduled',
  pin text,
  teacher_can_open boolean not null default false,
  opened_at timestamptz,
  opened_by uuid,
  closed_at timestamptz,
  closed_by uuid,
  created_at timestamptz not null default now(),
  check ((kind = 'questionnaire' and instrument_id is not null) or (kind = 'task' and form_id is not null and config_id is not null))
);
alter table public.questionnaire_attempts
  add constraint questionnaire_attempts_session_fk foreign key (session_id) references public.sessions on delete set null;

create table public.session_incidents (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.sessions on delete cascade,
  note text not null,
  reported_by uuid default auth.uid(),
  at timestamptz not null default now()
);

-- Main-study sessions may use only a frozen tutor version.
create or replace function app_private.session_checks() returns trigger
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare wave_kind public.wave_kind;
begin
  select w.kind into wave_kind from public.rounds r join public.waves w using (wave_id) where r.round_id = new.round_id;
  if new.kind = 'task' and wave_kind = 'main' then
    if not exists (select 1 from public.tutor_configs where config_id = new.config_id and frozen_at is not null) then
      raise exception 'Main-study sessions must use a frozen tutor version';
    end if;
    if new.backup_config_id is not null
       and not exists (select 1 from public.tutor_configs where config_id = new.backup_config_id and frozen_at is not null) then
      raise exception 'The backup tutor version must also be frozen';
    end if;
  end if;
  return new;
end $$;
create trigger sessions_checks before insert or update on public.sessions
  for each row execute function app_private.session_checks();
create trigger audit_sessions after insert or update or delete on public.sessions
  for each row execute function app_private.audit_change();

-- ---------------------------------------------------------------------------
-- Student tokens (issued by the student edge function, stored hashed)
-- ---------------------------------------------------------------------------
create table public.student_tokens (
  token_hash text primary key,
  student_code text not null references public.participants on update cascade on delete cascade,
  session_id uuid not null references public.sessions on delete cascade,
  device_id text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz,
  notice_ack_at timestamptz
);
create index on public.student_tokens (student_code, session_id);

-- ---------------------------------------------------------------------------
-- Logged task
-- ---------------------------------------------------------------------------
create table public.attempts (
  attempt_id uuid primary key default gen_random_uuid(),
  student_code text not null references public.participants on update cascade on delete cascade,
  session_id uuid not null references public.sessions on delete cascade,
  form_id text not null references public.task_forms on update cascade,
  started_at timestamptz not null default now(),
  part1_started_at timestamptz,
  part1_submitted_at timestamptz,
  part1_submit_type text check (part1_submit_type in ('student', 'timer')),
  part2_started_at timestamptz,
  part2_submitted_at timestamptz,
  part2_submit_type text check (part2_submit_type in ('student', 'timer')),
  device_id text,
  interruptions jsonb not null default '[]',
  provider_state jsonb not null default '{}',   -- e.g. Copilot Studio conversation id
  unique (student_code, session_id)
);

create table public.answer_events (
  event_id bigint generated always as identity primary key,
  attempt_id uuid not null references public.attempts on delete cascade,
  item_id text references public.test_items on update cascade,
  type text not null check (type in ('focus', 'blur', 'draft_change', 'option_chosen', 'paste', 'cleared')),
  value_snapshot text,
  char_count integer,
  client_time timestamptz,
  server_time timestamptz not null default now(),
  client_seq integer
);
create index on public.answer_events (attempt_id, item_id);
create unique index answer_events_dedupe on public.answer_events (attempt_id, client_seq);

create table public.final_answers (
  attempt_id uuid not null references public.attempts on delete cascade,
  item_id text not null references public.test_items on update cascade,
  response text,
  auto_score numeric,
  final_score numeric,
  updated_at timestamptz not null default now(),
  primary key (attempt_id, item_id)
);

create table public.chat_turns (
  turn_id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.attempts on delete cascade,
  turn_number integer not null,
  item_tag text references public.test_items on update cascade,   -- chosen by the student
  item_in_focus text,                                              -- inferred from the last focus event
  student_message text not null,
  message_sent_to_model text not null,                             -- after masking personal details
  pii_flag boolean not null default false,
  sent_at timestamptz not null default now(),
  tries jsonb not null default '[]',      -- [{try, raw, guard:{passed, reasons}, latency_ms, tokens_in, tokens_out, error}]
  regenerations integer not null default 0,
  guard_hits integer not null default 0,
  outcome text not null check (outcome in ('passed', 'fixed_hint', 'outage', 'rate_limited', 'too_long')),
  text_shown text not null,
  shown_at timestamptz,
  config_id uuid references public.tutor_configs,
  provider text,
  model text,
  tokens_in integer,
  tokens_out integer,
  latency_ms integer,
  via_backup boolean not null default false,
  unique (attempt_id, turn_number)
);

create table public.ui_events (
  id bigint generated always as identity primary key,
  attempt_id uuid not null references public.attempts on delete cascade,
  type text not null check (type in ('chat_opened', 'chat_copy', 'tab_hidden', 'tab_visible', 'connection_lost', 'reconnected', 'notice_ack', 'resume', 'part_started')),
  turn_id uuid references public.chat_turns on delete set null,
  copied_text text,
  detail jsonb,
  client_time timestamptz,
  server_time timestamptz not null default now(),
  client_seq integer
);
create index on public.ui_events (attempt_id);
create unique index ui_events_dedupe on public.ui_events (attempt_id, client_seq);

-- Evaluation runs of a tutor version before it is frozen.
create table public.tutor_eval_runs (
  id uuid primary key default gen_random_uuid(),
  config_id uuid not null references public.tutor_configs on delete cascade,
  run_at timestamptz not null default now(),
  run_by uuid default auth.uid(),
  prompts_total integer not null,
  leaks integer not null,
  regenerated integer not null,
  fixed_hints integer not null,
  results jsonb not null
);

-- Failed student sign-ins, used to slow down guessing.
create table public.student_login_failures (
  id bigint generated always as identity primary key,
  client_key text not null,          -- hashed IP + device id
  at timestamptz not null default now()
);
create index on public.student_login_failures (client_key, at);
