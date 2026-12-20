-- Questionnaire versions, deleting questions one at a time or in bulk, and
-- creating student accounts by the PI, research team, coders and raters.

-- ---------------------------------------------------------------------------
-- Questionnaire versions
-- ---------------------------------------------------------------------------
-- Each questionnaire row is one version. Versions of the same questionnaire
-- share a "family" (the ID of the first version). A new version starts as a
-- draft copy of an earlier one, so answers already given to the old version
-- keep pointing at the exact wording they were given to.
alter table public.instruments
  add column family text,
  add column status text not null default 'draft' check (status in ('draft', 'active', 'retired')),
  add column based_on text references public.instruments on update cascade on delete set null,
  add column notes text;
update public.instruments set family = instrument_id, status = 'active';

create or replace function app_private.instrument_defaults() returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.family := coalesce(nullif(trim(new.family), ''), new.instrument_id);
  return new;
end $$;
create trigger instrument_defaults before insert or update on public.instruments
  for each row execute function app_private.instrument_defaults();
alter table public.instruments alter column family set not null;
create index on public.instruments (family);

-- A locked version cannot have questions added, changed or removed.
create or replace function app_private.guard_locked_items() returns trigger
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare iid text := coalesce(new.instrument_id, old.instrument_id);
begin
  if exists (select 1 from public.instruments where instrument_id = iid and locked) then
    raise exception 'Questionnaire % is locked. Unlock it, or make a new version to change its questions.', iid;
  end if;
  if tg_op = 'UPDATE' and new.instrument_id <> old.instrument_id
     and exists (select 1 from public.instruments where instrument_id = old.instrument_id and locked) then
    raise exception 'Questionnaire % is locked.', old.instrument_id;
  end if;
  return coalesce(new, old);
end $$;
create trigger guard_locked_items before insert or update or delete on public.items
  for each row execute function app_private.guard_locked_items();

-- Copy a version, with all its questions, into a new draft version.
create or replace function public.new_instrument_version(
  p_from text, p_new_id text, p_version text, p_notes text default null
) returns text
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare src public.instruments;
begin
  if not app_private.is_pi() then raise exception 'Only the principal investigator can manage questionnaire versions'; end if;
  select * into src from public.instruments where instrument_id = p_from;
  if not found then raise exception 'Unknown questionnaire %', p_from; end if;
  if coalesce(p_new_id, '') !~ '^[A-Za-z0-9_.-]{1,40}$' then
    raise exception 'The new ID may use letters, digits, dots, dashes and underscores, up to 40 characters';
  end if;
  if coalesce(trim(p_version), '') = '' then raise exception 'Give the new version a version label, such as 2.0'; end if;
  if exists (select 1 from public.instruments where instrument_id = p_new_id) then
    raise exception 'The ID % is already used', p_new_id;
  end if;
  insert into public.instruments (instrument_id, version, title_vi, title_en, family, status, based_on, notes, locked)
  values (p_new_id, trim(p_version), src.title_vi, src.title_en, src.family, 'draft', p_from, p_notes, false);
  insert into public.items (instrument_id, item_code, part, sort_order, construct, subscale, target_dimension,
    orientation, source, text_vi, text_en, response_kind, scale_min, scale_max, scale_labels_vi, scale_labels_en,
    choices, reverse_scored, is_marker, part_title_vi, part_title_en, stem_vi, stem_en)
  select p_new_id, item_code, part, sort_order, construct, subscale, target_dimension,
    orientation, source, text_vi, text_en, response_kind, scale_min, scale_max, scale_labels_vi, scale_labels_en,
    choices, reverse_scored, is_marker, part_title_vi, part_title_en, stem_vi, stem_en
  from public.items where instrument_id = p_from;
  perform app_private.audit('new_instrument_version', 'instruments', p_new_id,
    jsonb_build_object('from', p_from, 'items', (select count(*) from public.items where instrument_id = p_new_id)));
  return p_new_id;
end $$;

-- Delete one or many questions from a version. Questions that already have
-- answers are never deleted; the call stops and names them.
create or replace function public.delete_items(p_instrument_id text, p_item_codes text[])
returns integer
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare used text[]; n integer;
begin
  if not app_private.is_pi() then raise exception 'Only the principal investigator can delete questions'; end if;
  if coalesce(cardinality(p_item_codes), 0) = 0 then raise exception 'Choose at least one question'; end if;
  if (select locked from public.instruments where instrument_id = p_instrument_id) then
    raise exception 'Questionnaire % is locked. Unlock it, or make a new version to change its questions.', p_instrument_id;
  end if;
  select array_agg(distinct item_code order by item_code) into used
    from public.questionnaire_responses
   where instrument_id = p_instrument_id and item_code = any (p_item_codes);
  if used is not null then
    raise exception 'These questions already have answers and cannot be deleted: %. Make a new version without them instead.',
      array_to_string(used, ', ');
  end if;
  delete from public.items where instrument_id = p_instrument_id and item_code = any (p_item_codes);
  get diagnostics n = row_count;
  perform app_private.audit('delete_items', 'instruments', p_instrument_id,
    jsonb_build_object('items', to_jsonb(p_item_codes), 'deleted', n));
  return n;
end $$;

-- Delete a whole version that was never used.
create or replace function public.delete_instrument_version(p_instrument_id text)
returns void
language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  if not app_private.is_pi() then raise exception 'Only the principal investigator can delete questionnaire versions'; end if;
  if not exists (select 1 from public.instruments where instrument_id = p_instrument_id) then
    raise exception 'Unknown questionnaire %', p_instrument_id;
  end if;
  if (select locked from public.instruments where instrument_id = p_instrument_id) then
    raise exception 'Questionnaire % is locked and cannot be deleted', p_instrument_id;
  end if;
  if exists (select 1 from public.questionnaire_responses where instrument_id = p_instrument_id)
     or exists (select 1 from public.questionnaire_attempts where instrument_id = p_instrument_id)
     or exists (select 1 from public.questionnaire_imports where instrument_id = p_instrument_id) then
    raise exception 'Questionnaire % already has answers. Mark it as retired instead of deleting it.', p_instrument_id;
  end if;
  if exists (select 1 from public.sessions where instrument_id = p_instrument_id) then
    raise exception 'A session uses questionnaire %. Remove it from that session first, or mark it as retired.', p_instrument_id;
  end if;
  update public.instruments set based_on = null where based_on = p_instrument_id;
  delete from public.items where instrument_id = p_instrument_id;
  delete from public.instruments where instrument_id = p_instrument_id;
  perform app_private.audit('delete_instrument_version', 'instruments', p_instrument_id, null);
end $$;

-- ---------------------------------------------------------------------------
-- Student accounts
-- ---------------------------------------------------------------------------
-- A student account is a student ID (such as S0001) joined to three random
-- characters (S0001-K7Q). The whole code is printed on the slip.
-- The PI, research team, coders and raters can create accounts.
-- Teachers, data-entry assistants and students cannot.
create or replace function app_private.can_create_students() returns boolean
language sql stable as $$ select app_private.staff_role() in ('pi', 'team', 'coder', 'rater') $$;

create or replace function app_private.random_suffix() returns text
language plpgsql volatile
set search_path = public, extensions, pg_temp
as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';  -- no 0/O, 1/I/L
  s text := '';
begin
  for j in 1..3 loop
    s := s || substr(alphabet, 1 + (get_byte(gen_random_bytes(1), 0) % length(alphabet)), 1);
  end loop;
  return s;
end $$;

-- Create a number of accounts with the next free IDs.
create or replace function public.generate_codes(p_class_code text, p_count integer, p_prefix text default 'S')
returns setof text
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  next_no integer;
  code text;
  wave text;
begin
  if not app_private.can_create_students() then
    raise exception 'Only the principal investigator, research team, coders and raters can create student accounts';
  end if;
  if p_count is null or p_count < 1 then raise exception 'count must be at least 1'; end if;
  if coalesce(p_prefix, '') !~ '^[A-Z]{1,2}$' then raise exception 'The prefix must be one or two capital letters'; end if;
  select c.wave_id into wave from public.classes c where c.class_code = p_class_code;
  if wave is null then raise exception 'unknown class %', p_class_code; end if;

  select coalesce(max((regexp_match(student_code, '^' || p_prefix || '(\d+)-'))[1]::integer), 0)
    into next_no from public.participants where student_code ~ ('^' || p_prefix || '\d+-');

  for i in 1..p_count loop
    loop
      code := p_prefix || lpad((next_no + i)::text, 4, '0') || '-' || app_private.random_suffix();
      exit when not exists (select 1 from public.participants where student_code = code);
    end loop;
    insert into public.participants (student_code, class_code, first_wave) values (code, p_class_code, wave);
    return next code;
  end loop;
  perform app_private.audit('generate_codes', 'classes', p_class_code, jsonb_build_object('count', p_count));
end $$;

-- Create accounts for IDs chosen by the team (for example S0101, S0102).
-- Each ID can be used once; the call stops if any ID is taken or malformed.
create or replace function public.create_student_accounts(p_class_code text, p_ids text[])
returns setof text
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  wave text;
  id text;
  clean text[];
  bad text[];
  taken text[];
  code text;
begin
  if not app_private.can_create_students() then
    raise exception 'Only the principal investigator, research team, coders and raters can create student accounts';
  end if;
  select c.wave_id into wave from public.classes c where c.class_code = p_class_code;
  if wave is null then raise exception 'unknown class %', p_class_code; end if;
  select array_agg(distinct upper(trim(x))) into clean from unnest(p_ids) x where trim(x) <> '';
  if clean is null then raise exception 'Give at least one student ID'; end if;
  select array_agg(x order by x) into bad from unnest(clean) x where x !~ '^[A-Z]{1,2}[0-9]{1,6}$';
  if bad is not null then
    raise exception 'These IDs are not in the form of one or two letters and up to six digits (such as S0101): %', array_to_string(bad, ', ');
  end if;
  select array_agg(x order by x) into taken from unnest(clean) x
   where exists (select 1 from public.participants p where p.student_code like x || '-%');
  if taken is not null then
    raise exception 'These IDs already have an account: %', array_to_string(taken, ', ');
  end if;
  foreach id in array (select array_agg(x order by x) from unnest(clean) x) loop
    code := id || '-' || app_private.random_suffix();
    insert into public.participants (student_code, class_code, first_wave) values (code, p_class_code, wave);
    return next code;
  end loop;
  perform app_private.audit('create_student_accounts', 'classes', p_class_code, jsonb_build_object('count', cardinality(clean)));
end $$;

-- Classes and accounts for the account pages. Coders and raters see only the
-- class, school and grade, and only each account's code and status: no
-- consent flags, answers, or study conditions.
create or replace function public.list_account_classes()
returns table (class_code text, school_code text, grade integer)
language sql stable security definer
set search_path = public, pg_temp
as $$
  select c.class_code, c.school_code, c.grade from public.classes c
  where app_private.can_create_students()
  order by c.class_code
$$;

create or replace function public.list_student_accounts(p_class_code text default null)
returns table (student_code text, class_code text, status text, created_at timestamptz)
language sql stable security definer
set search_path = public, pg_temp
as $$
  select p.student_code, p.class_code, p.status::text, p.created_at from public.participants p
  where app_private.can_create_students()
    and (p_class_code is null or p.class_code = p_class_code)
  order by p.student_code
$$;

-- Only signed-in staff may call these; each one checks the role itself.
revoke execute on function public.new_instrument_version(text, text, text, text) from public, anon;
revoke execute on function public.delete_items(text, text[]) from public, anon;
revoke execute on function public.delete_instrument_version(text) from public, anon;
revoke execute on function public.generate_codes(text, integer, text) from public, anon;
revoke execute on function public.create_student_accounts(text, text[]) from public, anon;
revoke execute on function public.list_account_classes() from public, anon;
revoke execute on function public.list_student_accounts(text) from public, anon;
grant execute on function public.new_instrument_version(text, text, text, text) to authenticated;
grant execute on function public.delete_items(text, text[]) to authenticated;
grant execute on function public.delete_instrument_version(text) to authenticated;
grant execute on function public.generate_codes(text, integer, text) to authenticated;
grant execute on function public.create_student_accounts(text, text[]) to authenticated;
grant execute on function public.list_account_classes() to authenticated;
grant execute on function public.list_student_accounts(text) to authenticated;
