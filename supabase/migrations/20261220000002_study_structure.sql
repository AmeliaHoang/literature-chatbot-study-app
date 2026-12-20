-- Waves, rounds, schools, classes, teachers and participants.
-- No table holds a student name, phone number or birth date.

create table public.waves (
  wave_id text primary key,                 -- e.g. PILOT, MAIN, G12
  name text not null,
  kind public.wave_kind not null,
  starts_on date,
  ends_on date,
  status text not null default 'planned' check (status in ('planned', 'active', 'closed')),
  created_at timestamptz not null default now()
);

create table public.rounds (
  round_id text primary key,                -- e.g. MAIN-Q1, MAIN-TEST, MAIN-TASK
  wave_id text not null references public.waves on update cascade,
  type public.round_type not null,
  label text not null,
  sort_order integer not null default 1,
  opens_at timestamptz,
  closes_at timestamptz,
  status text not null default 'planned' check (status in ('planned', 'open', 'closed'))
);

create table public.schools (
  school_code text primary key,             -- SCH01
  type text check (type in ('public', 'private')),
  setting text check (setting in ('urban', 'rural')),
  province text
);

create table public.teachers (
  teacher_code text primary key,            -- T01
  school_code text references public.schools on update cascade,
  interview_consent boolean not null default false,
  note text
);

create table public.classes (
  class_code text primary key,              -- SCH01-11A2
  school_code text not null references public.schools on update cascade,
  wave_id text not null references public.waves on update cascade,
  grade integer not null default 11,
  teacher_code text references public.teachers on update cascade
);

create table public.participants (
  student_code text primary key,            -- S0001-K7Q
  class_code text references public.classes on update cascade,
  first_wave text references public.waves on update cascade,
  self_code_hash text,                      -- optional backup code, one-way hash only
  parental_consent boolean not null default false,
  student_assent boolean not null default false,
  grades_consent boolean not null default false,
  interview_consent boolean not null default false,
  audio_consent boolean not null default false,
  status public.participant_status not null default 'active',
  withdrawn_at timestamptz,
  withdrawal_handling text check (withdrawal_handling in ('sealed', 'deleted')),
  gender text check (gender in ('male', 'female', 'prefer_not')),   -- A1, filled from the questionnaire
  created_at timestamptz not null default now()
);
create index on public.participants (class_code);
create index on public.participants (self_code_hash) where self_code_hash is not null;

create table public.class_history (
  student_code text not null references public.participants on update cascade on delete cascade,
  class_code text not null references public.classes on update cascade,
  wave_id text not null references public.waves on update cascade,
  recorded_at timestamptz not null default now(),
  primary key (student_code, wave_id, class_code)
);

-- Keep class_history in step whenever a participant's class changes.
create or replace function app_private.track_class() returns trigger
language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  if new.class_code is not null and (tg_op = 'INSERT' or new.class_code is distinct from old.class_code) then
    insert into public.class_history (student_code, class_code, wave_id)
    select new.student_code, new.class_code, c.wave_id from public.classes c where c.class_code = new.class_code
    on conflict do nothing;
  end if;
  return new;
end $$;
create trigger participants_class_history after insert or update of class_code on public.participants
  for each row execute function app_private.track_class();

create trigger audit_participants after update or delete on public.participants
  for each row execute function app_private.audit_change();

-- True when a student may be included in research data (consented, not withdrawn).
create or replace function app_private.included(p_code text) returns boolean
language sql stable security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.participants p
    where p.student_code = p_code and p.status = 'active' and p.parental_consent and p.student_assent
  )
$$;

-- Teachers and data-entry assistants see only their classes.
create or replace function app_private.can_access_class(p_class text) returns boolean
language sql stable security definer
set search_path = public, pg_temp
as $$
  select case app_private.staff_role()
    when 'pi' then true
    when 'team' then true
    when 'data_entry' then p_class = any (app_private.my_class_scope())
    when 'teacher' then p_class = any (app_private.my_class_scope())
      or exists (select 1 from public.classes c where c.class_code = p_class and c.teacher_code = app_private.my_teacher_code())
    else false
  end
$$;

-- ---------------------------------------------------------------------------
-- Bulk code generation. Codes are a readable number plus three random
-- characters, so they cannot be guessed in sequence. No upper limit.
-- ---------------------------------------------------------------------------
create or replace function public.generate_codes(p_class_code text, p_count integer, p_prefix text default 'S')
returns setof text
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';  -- no 0/O, 1/I/L
  next_no integer;
  code text;
  suffix text;
  i integer;
  j integer;
  wave text;
begin
  if not app_private.is_pi() then raise exception 'only the principal investigator can create codes'; end if;
  if p_count < 1 then raise exception 'count must be at least 1'; end if;
  select c.wave_id into wave from public.classes c where c.class_code = p_class_code;
  if wave is null then raise exception 'unknown class %', p_class_code; end if;

  select coalesce(max((regexp_match(student_code, '^' || p_prefix || '(\d+)-'))[1]::integer), 0)
    into next_no from public.participants where student_code ~ ('^' || p_prefix || '\d+-');

  for i in 1..p_count loop
    loop
      suffix := '';
      for j in 1..3 loop
        suffix := suffix || substr(alphabet, 1 + (get_byte(gen_random_bytes(1), 0) % length(alphabet)), 1);
      end loop;
      code := p_prefix || lpad((next_no + i)::text, 4, '0') || '-' || suffix;
      exit when not exists (select 1 from public.participants where student_code = code);
    end loop;
    insert into public.participants (student_code, class_code, first_wave) values (code, p_class_code, wave);
    return next code;
  end loop;
  perform app_private.audit('generate_codes', 'classes', p_class_code, jsonb_build_object('count', p_count));
end $$;
grant execute on function public.generate_codes(text, integer, text) to authenticated;

-- Withdrawal: one action. Records stay out of every export from now on; the
-- PI chooses whether they are sealed (kept, never exported) or deleted.
create or replace function public.withdraw_student(p_code text, p_handling text)
returns void language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  if not app_private.is_pi() then raise exception 'only the principal investigator can record a withdrawal'; end if;
  if p_handling not in ('sealed', 'deleted') then raise exception 'handling must be sealed or deleted'; end if;
  update public.participants
     set status = 'withdrawn', withdrawn_at = now(), withdrawal_handling = p_handling
   where student_code = p_code;
  if p_handling = 'deleted' then
    delete from public.questionnaire_responses where student_code = p_code;
    delete from public.covariates where student_code = p_code;
    delete from public.paper_responses where student_code = p_code;
    delete from public.sa_ratings where student_code = p_code;
    delete from public.attempts where student_code = p_code;   -- cascades to events, answers, chat
    delete from public.questionnaire_attempts where student_code = p_code;
    delete from public.indicators where student_code = p_code;
    delete from public.interview_records where person_code = p_code;
  end if;
  perform app_private.audit('withdraw', 'participants', p_code, jsonb_build_object('handling', p_handling));
end $$;
grant execute on function public.withdraw_student(text, text) to authenticated;
