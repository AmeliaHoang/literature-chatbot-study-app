-- Instruments, codebook items, in-app questionnaire, CSV imports, covariates.

create table public.instruments (
  instrument_id text primary key,            -- e.g. Q-MAIN
  version text not null,
  title_vi text,
  title_en text,
  approved_on date,
  locked boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.items (
  item_code text not null,                    -- e.g. A1, B3
  instrument_id text not null references public.instruments on update cascade,
  part text not null,                         -- part of the questionnaire, e.g. A, B
  sort_order integer not null,
  construct text,                             -- scale or construct code from the codebook; 'marker' for marker items
  subscale text,                              -- optional subscale code
  target_dimension text,                      -- optional extra coding dimension
  orientation text check (orientation in ('M', 'P')),
  source text,                                -- where the item comes from, e.g. New, Adapted, Marker
  text_vi text,
  text_en text,
  response_kind text not null default 'likert' check (response_kind in ('likert', 'choice')),
  scale_min integer not null default 1,
  scale_max integer not null default 5,
  scale_labels_vi text[],
  scale_labels_en text[],
  choices jsonb,                              -- for response_kind = choice: [{value, label_vi, label_en}]
  reverse_scored boolean not null default false,
  is_marker boolean not null default false,
  part_title_vi text,
  part_title_en text,
  stem_vi text,                               -- shared lead-in such as "In our Literature class, ..."
  stem_en text,
  primary key (instrument_id, item_code)
);

create table public.questionnaire_attempts (
  attempt_id uuid primary key default gen_random_uuid(),
  student_code text not null references public.participants on update cascade on delete cascade,
  round_id text not null references public.rounds on update cascade,
  session_id uuid,                            -- references sessions (added later)
  instrument_id text not null references public.instruments on update cascade,
  language_shown public.text_language not null default 'vi',
  started_at timestamptz not null default now(),
  submitted_at timestamptz,
  part_times jsonb not null default '{}',     -- {"B": {"entered": ts, "left": ts}, ...}
  unique (student_code, round_id)
);

create table public.questionnaire_imports (
  import_id uuid primary key default gen_random_uuid(),
  round_id text not null references public.rounds on update cascade,
  instrument_id text not null references public.instruments on update cascade,
  file_name text not null,
  file_hash text not null,
  column_map jsonb not null,
  uploaded_by uuid default auth.uid(),
  uploaded_at timestamptz not null default now(),
  rows_read integer not null default 0,
  rows_accepted integer not null default 0,
  error_report jsonb
);

create table public.questionnaire_responses (
  student_code text not null references public.participants on update cascade on delete cascade,
  round_id text not null references public.rounds on update cascade,
  instrument_id text not null,
  item_code text not null,
  value integer,
  missing_reason text check (missing_reason in ('skipped', 'not_shown', 'invalid')),
  source text not null check (source in ('in_app', 'import')),
  attempt_id uuid references public.questionnaire_attempts on delete cascade,
  import_id uuid references public.questionnaire_imports on delete set null,
  answered_at timestamptz not null default now(),
  primary key (student_code, round_id, item_code),
  foreign key (instrument_id, item_code) references public.items (instrument_id, item_code) on update cascade,
  check ((value is null) = (missing_reason is not null))
);

create table public.covariates (
  student_code text primary key references public.participants on update cascade on delete cascade,
  prior_lit_grade numeric,
  grade_scale text default '0-10',
  source text not null default 'school_record',
  entered_by uuid default auth.uid(),
  entered_at timestamptz not null default now()
);

-- A grade can be stored only when the matching consent flag is set.
create or replace function app_private.check_grades_consent() returns trigger
language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  if not exists (select 1 from public.participants where student_code = new.student_code and grades_consent and status = 'active') then
    raise exception 'No consent to access school grades for %', new.student_code;
  end if;
  return new;
end $$;
create trigger covariates_consent before insert or update on public.covariates
  for each row execute function app_private.check_grades_consent();

-- Validate and commit a CSV import already parsed in the browser.
-- p_rows: [{"student_code": "...", "values": {"B1": 4, "B2": null, ...}}]
create or replace function public.commit_questionnaire_import(
  p_round_id text, p_instrument_id text, p_file_name text, p_file_hash text,
  p_column_map jsonb, p_rows jsonb
) returns json
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  imp uuid;
  r jsonb;
  k text;
  v jsonb;
  item record;
  accepted integer := 0;
  read_n integer := 0;
  errors jsonb := '[]'::jsonb;
  row_ok boolean;
  n integer;
begin
  if not app_private.is_research() then raise exception 'not allowed'; end if;
  if exists (select 1 from public.questionnaire_imports where file_hash = p_file_hash and round_id = p_round_id) then
    raise exception 'This file was already imported for this round';
  end if;

  insert into public.questionnaire_imports (round_id, instrument_id, file_name, file_hash, column_map)
  values (p_round_id, p_instrument_id, p_file_name, p_file_hash, p_column_map) returning import_id into imp;

  for r in select * from jsonb_array_elements(p_rows) loop
    read_n := read_n + 1;
    row_ok := true;
    if not exists (select 1 from public.participants where student_code = r ->> 'student_code' and status = 'active') then
      errors := errors || jsonb_build_object('row', read_n, 'error', 'unknown or inactive code', 'code', r ->> 'student_code');
      continue;
    end if;
    for k, v in select * from jsonb_each(r -> 'values') loop
      select * into item from public.items where instrument_id = p_instrument_id and item_code = k;
      if not found then
        errors := errors || jsonb_build_object('row', read_n, 'error', 'unknown item', 'item', k);
        row_ok := false; continue;
      end if;
      if v is null or v = 'null'::jsonb or v #>> '{}' = '' then
        insert into public.questionnaire_responses (student_code, round_id, instrument_id, item_code, value, missing_reason, source, import_id)
        values (r ->> 'student_code', p_round_id, p_instrument_id, k, null, 'skipped', 'import', imp)
        on conflict (student_code, round_id, item_code) do nothing;
      else
        begin
          n := (v #>> '{}')::integer;
        exception when others then
          n := null;
        end;
        if n is null or n < item.scale_min or n > item.scale_max then
          errors := errors || jsonb_build_object('row', read_n, 'error', 'value out of range', 'item', k, 'value', v);
          insert into public.questionnaire_responses (student_code, round_id, instrument_id, item_code, value, missing_reason, source, import_id)
          values (r ->> 'student_code', p_round_id, p_instrument_id, k, null, 'invalid', 'import', imp)
          on conflict (student_code, round_id, item_code) do nothing;
          row_ok := false;
        else
          insert into public.questionnaire_responses (student_code, round_id, instrument_id, item_code, value, missing_reason, source, import_id)
          values (r ->> 'student_code', p_round_id, p_instrument_id, k, n, null, 'import', imp)
          on conflict (student_code, round_id, item_code) do nothing;
        end if;
      end if;
    end loop;
    if row_ok then accepted := accepted + 1; end if;
  end loop;

  update public.questionnaire_imports
     set rows_read = read_n, rows_accepted = accepted, error_report = errors
   where import_id = imp;
  perform app_private.audit('questionnaire_import', 'questionnaire_imports', imp::text,
    jsonb_build_object('rows_read', read_n, 'rows_accepted', accepted));
  return json_build_object('import_id', imp, 'rows_read', read_n, 'rows_accepted', accepted, 'errors', errors);
end $$;
grant execute on function public.commit_questionnaire_import(text, text, text, text, jsonb, jsonb) to authenticated;
