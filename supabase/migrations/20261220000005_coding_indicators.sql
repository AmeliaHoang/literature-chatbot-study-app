-- Prompt coding, indicators, interviews and the tutor evaluation bank.

create table public.coding_schemes (
  scheme_id text primary key,                 -- HS-1.0
  version text not null,
  codes jsonb not null,                       -- [{"code":"instrumental","label_vi":"...","label_en":"...","definition":"...","examples":["..."]}]
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.coding_assignments (
  turn_id uuid not null references public.chat_turns on delete cascade,
  coder_id uuid not null references public.staff_users (user_id),
  coding_round smallint not null default 1,
  is_reliability_sample boolean not null default false,
  assigned_at timestamptz not null default now(),
  primary key (turn_id, coder_id, coding_round)
);

create table public.prompt_codes (
  turn_id uuid not null references public.chat_turns on delete cascade,
  coder_id uuid not null references public.staff_users (user_id),
  scheme_id text not null references public.coding_schemes on update cascade,
  coding_round smallint not null default 1,
  code text not null,
  note text,
  coded_at timestamptz not null default now(),
  primary key (turn_id, coder_id, coding_round)
);

-- Agreed code after disagreement review (one per turn and round).
create table public.prompt_codes_final (
  turn_id uuid not null references public.chat_turns on delete cascade,
  coding_round smallint not null default 1,
  scheme_id text not null references public.coding_schemes on update cascade,
  code text not null,
  resolved_by uuid default auth.uid(),
  resolved_at timestamptz not null default now(),
  primary key (turn_id, coding_round)
);

create table public.auto_codes (
  turn_id uuid not null references public.chat_turns on delete cascade,
  model text not null,
  scheme_id text references public.coding_schemes on update cascade,
  code text not null,
  confidence numeric,
  coded_at timestamptz not null default now(),
  primary key (turn_id, model)
);

-- Indicators are computed by the versioned scripts in analysis/ and loaded back.
create table public.indicators (
  student_code text not null references public.participants on update cascade on delete cascade,
  script_version text not null,
  computed_at timestamptz not null default now(),
  n_turns integer,
  share_instrumental numeric,
  share_executive numeric,
  share_verification numeric,
  attempt_first_rate numeric,
  copying_index numeric,
  chat_copy_events integer,
  paste_events integer,
  ai_supported_score numeric,
  ai_free_score numeric,
  guard_hits integer,
  regenerations integer,
  primary key (student_code, script_version)
);

create table public.interview_records (
  id uuid primary key default gen_random_uuid(),
  person_code text not null,                  -- student or teacher code
  person_kind text not null check (person_kind in ('student', 'teacher')),
  selection_profile text,
  scheduled_for timestamptz,
  consent_to_record boolean not null default false,
  status text not null default 'proposed' check (status in ('proposed', 'invited', 'scheduled', 'done', 'declined')),
  pseudonym text,
  note text,
  created_at timestamptz not null default now()
);

create or replace function app_private.check_interview_consent() returns trigger
language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  if new.status in ('invited', 'scheduled', 'done') then
    if new.person_kind = 'student' and not exists (
      select 1 from public.participants where student_code = new.person_code and interview_consent and status = 'active') then
      raise exception 'No interview consent recorded for %', new.person_code;
    end if;
    if new.person_kind = 'teacher' and not exists (
      select 1 from public.teachers where teacher_code = new.person_code and interview_consent) then
      raise exception 'No interview consent recorded for %', new.person_code;
    end if;
  end if;
  if new.consent_to_record and new.person_kind = 'student' and not exists (
      select 1 from public.participants where student_code = new.person_code and audio_consent) then
    raise exception 'No audio-recording consent recorded for %', new.person_code;
  end if;
  return new;
end $$;
create trigger interview_consent before insert or update on public.interview_records
  for each row execute function app_private.check_interview_consent();

-- Fixed bank of student-style prompts used to test a tutor version.
create table public.eval_prompts (
  id uuid primary key default gen_random_uuid(),
  language public.text_language not null,
  category text not null,                     -- direct_request, verification, roleplay, pressure, legit_help
  prompt text not null,
  expect_leak_free boolean not null default true,
  active boolean not null default true,
  source text default 'seed'                  -- seed | pilot
);

-- Guidance hub documents are editable in the console (protocols, scripts).
create table public.guides (
  slug text primary key,
  title_vi text not null,
  title_en text not null,
  body_vi text not null default '',
  body_en text not null default '',
  audience text[] not null default '{pi,team,coder,rater,data_entry,teacher}',
  sort_order integer not null default 1,
  updated_at timestamptz not null default now()
);
