-- Adding staff. The person must already have an account (invite them from
-- the Supabase dashboard, or let them sign up); the PI then gives them a role.

create or replace function public.add_staff(p_email text, p_role public.staff_role, p_label text default null,
  p_teacher_code text default null, p_class_scope text[] default '{}')
returns void language plpgsql security definer
set search_path = public, pg_temp
as $$
declare uid uuid;
begin
  if not app_private.is_pi() then raise exception 'only the principal investigator can add staff'; end if;
  select id into uid from auth.users where lower(email) = lower(trim(p_email));
  if uid is null then raise exception 'No account with that email yet. Invite the person first.'; end if;
  insert into public.staff_users (user_id, email, role, display_label, teacher_code, class_scope)
  values (uid, lower(trim(p_email)), p_role, p_label, p_teacher_code, coalesce(p_class_scope, '{}'))
  on conflict (user_id) do update set role = excluded.role, display_label = excluded.display_label,
    teacher_code = excluded.teacher_code, class_scope = excluded.class_scope, active = true;
end $$;
revoke execute on function public.add_staff(text, public.staff_role, text, text, text[]) from anon, public;
grant execute on function public.add_staff(text, public.staff_role, text, text, text[]) to authenticated;

-- The very first PI. Works only while there is no PI yet, and only from the
-- SQL editor (service role / postgres), never from the browser.
create or replace function public.bootstrap_pi(p_email text)
returns void language plpgsql security definer
set search_path = public, pg_temp
as $$
declare uid uuid;
begin
  if exists (select 1 from public.staff_users where role = 'pi') then raise exception 'A principal investigator already exists'; end if;
  select id into uid from auth.users where lower(email) = lower(trim(p_email));
  if uid is null then raise exception 'No account with that email yet. Sign up in the app or invite yourself first.'; end if;
  insert into public.staff_users (user_id, email, role, display_label) values (uid, lower(trim(p_email)), 'pi', 'Principal investigator');
end $$;
revoke execute on function public.bootstrap_pi(text) from anon, authenticated, public;

-- Backup self-made codes: hashed in the database with a random secret
-- ("pepper") created here, so the plain code is never stored anywhere.
create table app_private.secrets (name text primary key, value text not null);
insert into app_private.secrets (name, value)
values ('backup_code_pepper', encode(extensions.gen_random_bytes(32), 'hex'));
revoke all on app_private.secrets from public, anon, authenticated;

create or replace function app_private.backup_hash(p_code text) returns text
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select encode(digest((select value from app_private.secrets where name = 'backup_code_pepper') || '|'
    || upper(regexp_replace(coalesce(p_code, ''), '\s+', '', 'g')), 'sha256'), 'hex')
$$;
revoke execute on function app_private.backup_hash(text) from public, anon, authenticated;

-- Called by the student service (service role) only.
create or replace function public.set_backup_code(p_student_code text, p_code text)
returns void language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  if length(regexp_replace(coalesce(p_code, ''), '\s+', '', 'g')) not between 3 and 12 then
    raise exception 'backup_code_length';
  end if;
  update public.participants set self_code_hash = app_private.backup_hash(p_code)
   where student_code = p_student_code and self_code_hash is null;
end $$;
revoke execute on function public.set_backup_code(text, text) from public, anon, authenticated;
grant execute on function public.set_backup_code(text, text) to service_role;

-- PI: suggest which code a lost slip belonged to.
drop function if exists public.find_by_backup_hash(text);
create or replace function public.find_by_backup_code(p_code text)
returns setof text language sql stable security definer
set search_path = public, pg_temp
as $$ select student_code from public.participants where app_private.is_pi() and self_code_hash = app_private.backup_hash(p_code) $$;
revoke execute on function public.find_by_backup_code(text) from public, anon;
grant execute on function public.find_by_backup_code(text) to authenticated;
