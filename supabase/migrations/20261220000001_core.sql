-- Literature chatbot study: core types, staff accounts and access helpers.
-- Students never sign in to the database directly. They use the `student`
-- and `tutor` edge functions, which run with the service role. Row-level
-- security below is therefore written for staff accounts only.

create extension if not exists pgcrypto with schema extensions;

create schema if not exists app_private;
revoke all on schema app_private from public;
grant usage on schema app_private to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.staff_role as enum ('pi', 'team', 'coder', 'rater', 'data_entry', 'teacher');
create type public.wave_kind as enum ('pilot', 'main', 'followup', 'practice');
create type public.round_type as enum ('questionnaire', 'paper_test', 'logged_task', 'resurvey');
create type public.participant_status as enum ('active', 'withdrawn', 'non_participant');
create type public.text_language as enum ('vi', 'en');
create type public.text_genre as enum ('literary', 'informational');
create type public.item_form as enum ('paper', 'task_part1', 'task_part2');
create type public.item_type as enum ('mc', 'sa');
create type public.session_status as enum ('scheduled', 'open', 'closed');

-- ---------------------------------------------------------------------------
-- App-wide settings (one row)
-- ---------------------------------------------------------------------------
create table public.app_settings (
  id boolean primary key default true check (id),
  require_staff_mfa boolean not null default true,
  backup_code_enabled boolean not null default false,
  small_group_min integer not null default 5,
  default_language public.text_language not null default 'vi',
  updated_at timestamptz not null default now()
);
insert into public.app_settings default values;

-- ---------------------------------------------------------------------------
-- Staff accounts
-- ---------------------------------------------------------------------------
create table public.staff_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  display_label text,                      -- e.g. "Coder 1"; never a student name
  role public.staff_role not null,
  teacher_code text,                       -- for role = teacher
  class_scope text[] not null default '{}',-- for teacher and data_entry
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Role of the signed-in staff member, or null. When the PI requires a second
-- factor, the session must be at assurance level aal2.
create or replace function app_private.staff_role()
returns public.staff_role
language sql stable security definer
set search_path = public, pg_temp
as $$
  select s.role
  from public.staff_users s
  where s.user_id = auth.uid()
    and s.active
    and (
      not (select require_staff_mfa from public.app_settings where id)
      or coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
    )
$$;

create or replace function app_private.is_pi() returns boolean
language sql stable as $$ select app_private.staff_role() = 'pi' $$;

create or replace function app_private.is_research() returns boolean
language sql stable as $$ select app_private.staff_role() in ('pi', 'team') $$;

create or replace function app_private.my_class_scope() returns text[]
language sql stable security definer
set search_path = public, pg_temp
as $$ select coalesce((select class_scope from public.staff_users where user_id = auth.uid() and active), '{}') $$;

create or replace function app_private.my_teacher_code() returns text
language sql stable security definer
set search_path = public, pg_temp
as $$ select teacher_code from public.staff_users where user_id = auth.uid() and active $$;

-- Lets the front end ask "who am I" without reading the whole staff table.
create or replace function public.whoami()
returns json
language sql stable security definer
set search_path = public, pg_temp
as $$
  select json_build_object(
    'user_id', s.user_id,
    'email', s.email,
    'role', s.role,
    'active', s.active,
    'class_scope', s.class_scope,
    'teacher_code', s.teacher_code,
    'mfa_required', (select require_staff_mfa from public.app_settings where id),
    'aal', coalesce(auth.jwt() ->> 'aal', 'aal1'),
    'access_ok', app_private.staff_role() is not null
  )
  from public.staff_users s where s.user_id = auth.uid()
$$;
grant execute on function public.whoami() to authenticated;

-- ---------------------------------------------------------------------------
-- Audit log
-- ---------------------------------------------------------------------------
create table public.audit_log (
  id bigint generated always as identity primary key,
  user_id uuid,
  actor text not null default 'staff',     -- staff | student-service | system
  action text not null,
  record_type text,
  record_id text,
  detail jsonb,
  export_file_hash text,
  at timestamptz not null default now()
);

create or replace function app_private.audit(p_action text, p_type text, p_id text, p_detail jsonb default null)
returns void language sql security definer
set search_path = public, pg_temp
as $$
  insert into public.audit_log (user_id, action, record_type, record_id, detail)
  values (auth.uid(), p_action, p_type, p_id, p_detail)
$$;

-- Staff call this when they view individual records or make an export.
create or replace function public.log_access(p_action text, p_record_type text, p_record_id text, p_detail jsonb default null, p_file_hash text default null)
returns void language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  if app_private.staff_role() is null then
    raise exception 'not allowed';
  end if;
  insert into public.audit_log (user_id, action, record_type, record_id, detail, export_file_hash)
  values (auth.uid(), p_action, p_record_type, p_record_id, p_detail, p_file_hash);
end $$;
grant execute on function public.log_access(text, text, text, jsonb, text) to authenticated;

-- Generic trigger: record every change to settings-like tables.
create or replace function app_private.audit_change() returns trigger
language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.audit_log (user_id, actor, action, record_type, record_id, detail)
  values (
    auth.uid(),
    case when auth.uid() is null then 'system' else 'staff' end,
    lower(tg_op),
    tg_table_name,
    coalesce(
      (case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end) ->> 'id',
      (case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end) ->> 'config_id',
      (case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end) ->> 'session_id',
      (case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end) ->> 'student_code',
      (case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end) ->> 'user_id'
    ),
    case when tg_op = 'UPDATE' then jsonb_build_object('before', to_jsonb(old), 'after', to_jsonb(new))
         when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end
  );
  return coalesce(new, old);
end $$;

create trigger audit_staff_users after insert or update or delete on public.staff_users
  for each row execute function app_private.audit_change();
create trigger audit_app_settings after update on public.app_settings
  for each row execute function app_private.audit_change();
