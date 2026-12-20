-- Session control, live counts, class summaries, coding and rating queues,
-- agreement statistics, the round-matching report, and export views.

-- ---------------------------------------------------------------------------
-- Auto-scoring of multiple-choice answers
-- ---------------------------------------------------------------------------
create or replace function app_private.autoscore_final() returns trigger
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare it record;
begin
  select type, answer_key into it from public.test_items where item_id = new.item_id;
  if it.type = 'mc' then
    new.auto_score := case when upper(trim(coalesce(new.response, ''))) = upper(it.answer_key) then 1 else 0 end;
    new.final_score := coalesce(new.final_score, new.auto_score);
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger final_answers_autoscore before insert or update of response on public.final_answers
  for each row execute function app_private.autoscore_final();

create or replace function app_private.autoscore_paper() returns trigger
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare it record;
begin
  select type, answer_key into it from public.test_items where item_id = new.item_id;
  if it.type = 'mc' then
    new.score := case when upper(trim(coalesce(new.raw_response, ''))) = upper(it.answer_key) then 1 else 0 end;
  end if;
  return new;
end $$;
create trigger paper_autoscore before insert or update of raw_response on public.paper_responses
  for each row execute function app_private.autoscore_paper();

-- Rated short answers flow back into final_answers (logged task): mean of round-1 ratings.
create or replace function app_private.rating_to_final() returns trigger
language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  if new.source = 'task' and new.score is not null then
    update public.final_answers fa
       set final_score = (select avg(score) from public.sa_ratings r
                           where r.student_code = new.student_code and r.item_id = new.item_id
                             and r.source = 'task' and r.score is not null)
      from public.attempts a
     where fa.attempt_id = a.attempt_id and a.student_code = new.student_code and fa.item_id = new.item_id;
  end if;
  return new;
end $$;
create trigger ratings_to_final after insert or update of score on public.sa_ratings
  for each row execute function app_private.rating_to_final();

-- ---------------------------------------------------------------------------
-- Session control (PI always; teachers when the PI allows it)
-- ---------------------------------------------------------------------------
create or replace function app_private.can_control_session(p_session uuid) returns boolean
language sql stable security definer
set search_path = public, pg_temp
as $$
  select app_private.is_pi() or exists (
    select 1 from public.sessions s
    where s.session_id = p_session and s.teacher_can_open
      and app_private.staff_role() = 'teacher' and app_private.can_access_class(s.class_code))
$$;

create or replace function public.open_session(p_session_id uuid)
returns json language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare new_pin text;
begin
  if not app_private.can_control_session(p_session_id) then raise exception 'not allowed'; end if;
  new_pin := lpad(((get_byte(gen_random_bytes(1), 0) * 256 * 256 + get_byte(gen_random_bytes(1), 0) * 256
                    + get_byte(gen_random_bytes(1), 0)) % 1000000)::text, 6, '0');
  update public.sessions
     set status = 'open', pin = new_pin, opened_at = now(), opened_by = auth.uid(), closed_at = null
   where session_id = p_session_id;
  return json_build_object('session_id', p_session_id, 'pin', new_pin);
end $$;

create or replace function public.close_session(p_session_id uuid)
returns void language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  if not app_private.can_control_session(p_session_id) then raise exception 'not allowed'; end if;
  update public.sessions set status = 'closed', closed_at = now(), closed_by = auth.uid(), pin = null
   where session_id = p_session_id;
  update public.student_tokens set revoked_at = now() where session_id = p_session_id and revoked_at is null;
end $$;

-- PI only: switch a session to its pre-approved backup tutor version.
create or replace function public.set_backup_active(p_session_id uuid, p_active boolean)
returns void language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  if not app_private.is_pi() then raise exception 'not allowed'; end if;
  update public.sessions set backup_active = p_active
   where session_id = p_session_id and (not p_active or backup_config_id is not null);
  if not found then raise exception 'This session has no backup version'; end if;
end $$;

-- Counts only: no codes, answers or chat.
create or replace function public.session_live_counts(p_session_id uuid)
returns json language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare s record; result json;
begin
  select * into s from public.sessions where session_id = p_session_id;
  if s is null then raise exception 'unknown session'; end if;
  if not (app_private.is_research() or app_private.can_access_class(s.class_code)) then raise exception 'not allowed'; end if;
  if s.kind = 'task' then
    select json_build_object(
      'enrolled', (select count(*) from public.participants p where p.class_code = s.class_code and p.status = 'active'),
      'signed_in', (select count(distinct t.student_code) from public.student_tokens t where t.session_id = s.session_id),
      'working', (select count(*) from public.attempts a where a.session_id = s.session_id and a.part2_submitted_at is null
                    and exists (select 1 from public.student_tokens t where t.session_id = s.session_id and t.student_code = a.student_code
                                and t.revoked_at is null and t.last_seen_at > now() - interval '90 seconds')),
      'submitted', (select count(*) from public.attempts a where a.session_id = s.session_id and a.part2_submitted_at is not null),
      'disconnected', (select count(*) from public.attempts a where a.session_id = s.session_id and a.part2_submitted_at is null
                    and not exists (select 1 from public.student_tokens t where t.session_id = s.session_id and t.student_code = a.student_code
                                and t.revoked_at is null and t.last_seen_at > now() - interval '90 seconds'))
    ) into result;
  else
    select json_build_object(
      'enrolled', (select count(*) from public.participants p where p.class_code = s.class_code and p.status = 'active'),
      'signed_in', (select count(distinct t.student_code) from public.student_tokens t where t.session_id = s.session_id),
      'working', (select count(*) from public.questionnaire_attempts q where q.session_id = s.session_id and q.submitted_at is null
                    and exists (select 1 from public.student_tokens t where t.session_id = s.session_id and t.student_code = q.student_code
                                and t.revoked_at is null and t.last_seen_at > now() - interval '90 seconds')),
      'submitted', (select count(*) from public.questionnaire_attempts q where q.session_id = s.session_id and q.submitted_at is not null),
      'disconnected', (select count(*) from public.questionnaire_attempts q where q.session_id = s.session_id and q.submitted_at is null
                    and not exists (select 1 from public.student_tokens t where t.session_id = s.session_id and t.student_code = q.student_code
                                and t.revoked_at is null and t.last_seen_at > now() - interval '90 seconds'))
    ) into result;
  end if;
  return result;
end $$;

-- Class-level summary for teachers and schools, with small groups suppressed.
create or replace function public.class_summary(p_class_code text)
returns json language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare
  min_n integer := (select small_group_min from public.app_settings where id);
  n integer;
  result json;
begin
  if not (app_private.is_research() or app_private.can_access_class(p_class_code)) then raise exception 'not allowed'; end if;
  select count(distinct a.student_code) into n
    from public.attempts a join public.sessions s using (session_id)
   where s.class_code = p_class_code and a.part2_submitted_at is not null and app_private.included(a.student_code);
  if n < min_n then
    return json_build_object('class_code', p_class_code, 'suppressed', true, 'min_group', min_n);
  end if;
  with per_student as (
    select a.student_code,
      sum(fa.final_score) filter (where i.form = 'task_part1') as part1,
      sum(i.max_score) filter (where i.form = 'task_part1') as part1_max,
      sum(fa.final_score) filter (where i.form = 'task_part2') as part2,
      sum(i.max_score) filter (where i.form = 'task_part2') as part2_max,
      (select count(*) from public.chat_turns c where c.attempt_id = a.attempt_id) as turns
    from public.attempts a
    join public.sessions s using (session_id)
    join public.final_answers fa using (attempt_id)
    join public.test_items i using (item_id)
    where s.class_code = p_class_code and a.part2_submitted_at is not null and app_private.included(a.student_code)
    group by a.student_code, a.attempt_id
  )
  select json_build_object(
    'class_code', p_class_code, 'suppressed', false, 'n_students', count(*),
    'mean_part1_pct', round(avg(100.0 * part1 / nullif(part1_max, 0)), 1),
    'mean_part2_pct', round(avg(100.0 * part2 / nullif(part2_max, 0)), 1),
    'mean_chat_turns', round(avg(turns), 1)
  ) into result from per_student;
  return result;
end $$;

-- ---------------------------------------------------------------------------
-- Prompt coding (blind: coders never see student codes, classes or scores)
-- ---------------------------------------------------------------------------
create or replace function public.assign_coding(p_coder_ids uuid[], p_sample_share numeric default 0.2, p_round smallint default 1)
returns json language plpgsql security definer
set search_path = public, pg_temp
as $$
declare t record; i integer := 0; n_sample integer := 0;
begin
  if not app_private.is_pi() then raise exception 'not allowed'; end if;
  if array_length(p_coder_ids, 1) is null or array_length(p_coder_ids, 1) < 2 then
    raise exception 'Choose two coders';
  end if;
  for t in
    select c.turn_id from public.chat_turns c join public.attempts a using (attempt_id)
    where app_private.included(a.student_code)
      and not exists (select 1 from public.coding_assignments ca where ca.turn_id = c.turn_id and ca.coding_round = p_round)
    order by random()
  loop
    i := i + 1;
    if random() < p_sample_share then
      insert into public.coding_assignments (turn_id, coder_id, coding_round, is_reliability_sample)
      values (t.turn_id, p_coder_ids[1], p_round, true), (t.turn_id, p_coder_ids[2], p_round, true);
      n_sample := n_sample + 1;
    else
      insert into public.coding_assignments (turn_id, coder_id, coding_round)
      values (t.turn_id, p_coder_ids[1 + (i % 2)], p_round);
    end if;
  end loop;
  perform app_private.audit('assign_coding', 'coding_assignments', p_round::text, jsonb_build_object('turns', i, 'sample', n_sample));
  return json_build_object('turns_assigned', i, 'reliability_sample', n_sample);
end $$;

create or replace function public.coder_queue()
returns table (turn_id uuid, coding_round smallint, turn_number integer, item_stem text, student_message text, text_shown text, prior_context jsonb)
language sql stable security definer
set search_path = public, pg_temp
as $$
  select c.turn_id, ca.coding_round, c.turn_number, i.stem, c.message_sent_to_model, c.text_shown,
    (select coalesce(jsonb_agg(jsonb_build_object('student', p.message_sent_to_model, 'tutor', p.text_shown) order by p.turn_number), '[]')
       from public.chat_turns p where p.attempt_id = c.attempt_id and p.turn_number < c.turn_number and p.turn_number >= c.turn_number - 2)
  from public.coding_assignments ca
  join public.chat_turns c using (turn_id)
  left join public.test_items i on i.item_id = c.item_tag
  where ca.coder_id = auth.uid() and app_private.staff_role() = 'coder'
    and not exists (select 1 from public.prompt_codes pc where pc.turn_id = ca.turn_id and pc.coder_id = ca.coder_id and pc.coding_round = ca.coding_round)
  order by c.turn_id
  limit 200
$$;

create or replace function public.save_prompt_code(p_turn_id uuid, p_round smallint, p_scheme_id text, p_code text, p_note text default null)
returns void language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  if app_private.staff_role() not in ('coder', 'pi') then raise exception 'not allowed'; end if;
  if not exists (select 1 from public.coding_assignments where turn_id = p_turn_id and coder_id = auth.uid() and coding_round = p_round) then
    raise exception 'This turn is not assigned to you';
  end if;
  if not exists (select 1 from public.coding_schemes s, jsonb_array_elements(s.codes) c
                 where s.scheme_id = p_scheme_id and c ->> 'code' = p_code) then
    raise exception 'Unknown code %', p_code;
  end if;
  insert into public.prompt_codes (turn_id, coder_id, scheme_id, coding_round, code, note)
  values (p_turn_id, auth.uid(), p_scheme_id, p_round, p_code, p_note)
  on conflict (turn_id, coder_id, coding_round) do update set code = excluded.code, note = excluded.note, coded_at = now();
end $$;

-- Cohen's kappa on the double-coded reliability sample.
create or replace function public.coding_agreement(p_round smallint default 1)
returns json language sql stable security definer
set search_path = public, pg_temp
as $$
  with pairs as (
    select a.turn_id, a.code c1, b.code c2
    from public.prompt_codes a join public.prompt_codes b
      on a.turn_id = b.turn_id and a.coding_round = b.coding_round and a.coder_id < b.coder_id
    join public.coding_assignments ca on ca.turn_id = a.turn_id and ca.coder_id = a.coder_id and ca.coding_round = a.coding_round
    where ca.is_reliability_sample and a.coding_round = p_round
  ),
  n as (select count(*)::numeric n from pairs),
  po as (select avg((c1 = c2)::int)::numeric po from pairs),
  ks as (select c1 k from pairs union select c2 from pairs),
  pe as (
    select sum(((select count(*) from pairs where c1 = ks.k) / n.n) * ((select count(*) from pairs where c2 = ks.k) / n.n)) pe
    from ks, n
  )
  select case
    when not app_private.is_research() then null
    when (select n from n) = 0 then json_build_object('n', 0)
    else json_build_object('n', (select n from n), 'agreement', round((select po from po), 3),
      'kappa', case when (select pe from pe) = 1 then null
                    else round(((select po from po) - (select pe from pe)) / (1 - (select pe from pe)), 3) end,
      'disagreements', (select count(*) from pairs where c1 <> c2))
  end
$$;

-- ---------------------------------------------------------------------------
-- Short-answer rating (blind)
-- ---------------------------------------------------------------------------
create or replace function public.assign_ratings(p_rater_ids uuid[], p_source text, p_sample_share numeric default 0.2)
returns json language plpgsql security definer
set search_path = public, pg_temp
as $$
declare r record; i integer := 0; n_sample integer := 0;
begin
  if not app_private.is_pi() then raise exception 'not allowed'; end if;
  if array_length(p_rater_ids, 1) is null then raise exception 'Choose at least one rater'; end if;
  for r in
    select x.student_code, x.item_id, x.response from (
      select a.student_code, fa.item_id, fa.response from public.final_answers fa
      join public.attempts a using (attempt_id) join public.test_items i using (item_id)
      where p_source = 'task' and i.type = 'sa'
      union all
      select pr.student_code, pr.item_id, pr.raw_response from public.paper_responses pr join public.test_items i using (item_id)
      where p_source = 'paper' and i.type = 'sa' and pr.entry_round = 1
    ) x
    where app_private.included(x.student_code)
      and not exists (select 1 from public.sa_ratings s where s.student_code = x.student_code and s.item_id = x.item_id and s.source = p_source)
    order by random()
  loop
    i := i + 1;
    if array_length(p_rater_ids, 1) >= 2 and random() < p_sample_share then
      insert into public.sa_ratings (student_code, item_id, source, response_text, rater_id, is_reliability_sample)
      values (r.student_code, r.item_id, p_source, r.response, p_rater_ids[1], true),
             (r.student_code, r.item_id, p_source, r.response, p_rater_ids[2], true);
      n_sample := n_sample + 1;
    else
      insert into public.sa_ratings (student_code, item_id, source, response_text, rater_id)
      values (r.student_code, r.item_id, p_source, r.response, p_rater_ids[1 + (i % array_length(p_rater_ids, 1))]);
    end if;
  end loop;
  return json_build_object('answers_assigned', i, 'reliability_sample', n_sample);
end $$;

create or replace function public.rater_queue()
returns table (rating_id uuid, item_stem text, rubric text, max_score integer, passage_title text, response_text text)
language sql stable security definer
set search_path = public, pg_temp
as $$
  select r.rating_id, i.stem, i.rubric, i.max_score, p.title, r.response_text
  from public.sa_ratings r join public.test_items i using (item_id) join public.passages p using (passage_id)
  where r.rater_id = auth.uid() and r.score is null and app_private.staff_role() = 'rater'
  order by r.item_id, random()
  limit 200
$$;

create or replace function public.save_rating(p_rating_id uuid, p_score numeric)
returns void language plpgsql security definer
set search_path = public, pg_temp
as $$
declare mx integer;
begin
  select i.max_score into mx from public.sa_ratings r join public.test_items i using (item_id)
   where r.rating_id = p_rating_id and r.rater_id = auth.uid();
  if mx is null then raise exception 'This answer is not assigned to you'; end if;
  if p_score < 0 or p_score > mx then raise exception 'Score must be between 0 and %', mx; end if;
  update public.sa_ratings set score = p_score, rated_at = now() where rating_id = p_rating_id;
end $$;

create or replace function public.rating_agreement(p_source text)
returns json language sql stable security definer
set search_path = public, pg_temp
as $$
  with pairs as (
    select a.score s1, b.score s2 from public.sa_ratings a join public.sa_ratings b
      on a.student_code = b.student_code and a.item_id = b.item_id and a.source = b.source and a.rater_id < b.rater_id
    where a.source = p_source and a.is_reliability_sample and a.score is not null and b.score is not null
  )
  select case when not app_private.is_research() then null else
    json_build_object('n', count(*), 'exact_agreement', round(avg((s1 = s2)::int), 3),
      'within_one', round(avg((abs(s1 - s2) <= 1)::int), 3), 'correlation', round(corr(s1, s2)::numeric, 3)) end
  from pairs
$$;

-- ---------------------------------------------------------------------------
-- Matching students across rounds
-- ---------------------------------------------------------------------------
create or replace function public.round_matching_report()
returns json language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare result json;
begin
  if not app_private.is_research() then raise exception 'not allowed'; end if;
  with expected as (
    select r.round_id, r.type, r.wave_id, p.student_code
    from public.rounds r
    join public.class_history h on h.wave_id = r.wave_id
    join public.participants p on p.student_code = h.student_code
    where p.status = 'active' and p.parental_consent and p.student_assent
    group by r.round_id, r.type, r.wave_id, p.student_code
  ),
  have as (
    select round_id, student_code from public.questionnaire_responses group by 1, 2
    union
    select s.round_id, a.student_code from public.attempts a join public.sessions s using (session_id)
    union
    select r.round_id, pr.student_code from public.paper_responses pr
      join public.participants p using (student_code)
      join public.class_history h on h.student_code = p.student_code
      join public.rounds r on r.wave_id = h.wave_id and r.type = 'paper_test'
  ),
  per_round as (
    select e.round_id,
      count(*) as expected,
      count(h.student_code) as present,
      coalesce(jsonb_agg(e.student_code order by e.student_code) filter (where h.student_code is null), '[]') as missing
    from expected e left join have h on h.round_id = e.round_id and h.student_code = e.student_code
    group by e.round_id
  ),
  dup as (
    select self_code_hash, jsonb_agg(student_code order by student_code) codes
    from public.participants where self_code_hash is not null group by 1 having count(*) > 1
  ),
  multi_class as (
    select student_code, wave_id, jsonb_agg(class_code) classes from public.class_history group by 1, 2 having count(*) > 1
  ),
  unknown_import as (
    select jsonb_agg(e) errs from public.questionnaire_imports qi, jsonb_array_elements(coalesce(qi.error_report, '[]')) e
    where e ->> 'error' = 'unknown or inactive code'
  )
  select json_build_object(
    'rounds', (select coalesce(json_agg(per_round order by round_id), '[]') from per_round),
    'possible_duplicates', (select coalesce(json_agg(codes), '[]') from dup),
    'class_changes', (select coalesce(json_agg(multi_class), '[]') from multi_class),
    'unknown_codes_in_imports', (select coalesce(errs, '[]') from unknown_import),
    'clear', not exists (select 1 from dup) and not exists (select 1 from per_round where jsonb_array_length(missing) > 0)
  ) into result;
  return result;
end $$;

-- Suggest a match for a lost slip from the backup code hash (PI confirms).
create or replace function public.find_by_backup_hash(p_hash text)
returns setof text language sql stable security definer
set search_path = public, pg_temp
as $$ select student_code from public.participants where app_private.is_pi() and self_code_hash = p_hash $$;

-- ---------------------------------------------------------------------------
-- Export views (security_invoker: the caller's row-level rules apply).
-- Withdrawn students and students without consent are always left out.
-- ---------------------------------------------------------------------------
create view public.v_task_results with (security_invoker = true) as
select a.attempt_id, a.student_code, s.class_code, c.school_code, r.wave_id, s.round_id, a.form_id, f.language as task_language,
  f.counterbalance_label,
  sum(fa.final_score) filter (where i.form = 'task_part1') as part1_score,
  sum(i.max_score) filter (where i.form = 'task_part1') as part1_max,
  sum(fa.final_score) filter (where i.form = 'task_part2') as part2_score,
  sum(i.max_score) filter (where i.form = 'task_part2') as part2_max,
  extract(epoch from (a.part1_submitted_at - a.part1_started_at))::integer as part1_seconds,
  extract(epoch from (a.part2_submitted_at - a.part2_started_at))::integer as part2_seconds,
  a.part1_submit_type, a.part2_submit_type,
  (select count(*) from public.chat_turns t where t.attempt_id = a.attempt_id) as chat_turns,
  (select coalesce(sum(t.guard_hits), 0) from public.chat_turns t where t.attempt_id = a.attempt_id) as guard_hits,
  (select coalesce(sum(t.regenerations), 0) from public.chat_turns t where t.attempt_id = a.attempt_id) as regenerations,
  (select count(*) from public.ui_events u where u.attempt_id = a.attempt_id and u.type = 'chat_copy') as chat_copy_events,
  (select count(*) from public.answer_events e where e.attempt_id = a.attempt_id and e.type = 'paste') as paste_events,
  jsonb_array_length(a.interruptions) as interruptions,
  (select tc.name || ' v' || tc.version from public.tutor_configs tc where tc.config_id = s.config_id) as tutor_version
from public.attempts a
join public.sessions s using (session_id)
join public.classes c on c.class_code = s.class_code
join public.rounds r on r.round_id = s.round_id
join public.task_forms f on f.form_id = a.form_id
left join public.final_answers fa on fa.attempt_id = a.attempt_id
left join public.test_items i on i.item_id = fa.item_id
where app_private.included(a.student_code)
group by a.attempt_id, a.student_code, s.class_code, c.school_code, r.wave_id, s.round_id, a.form_id, f.language,
  f.counterbalance_label, s.config_id;

create view public.v_chat_log with (security_invoker = true) as
select a.student_code, s.class_code, s.round_id, a.form_id, t.turn_id, t.turn_number, t.item_tag, t.item_in_focus,
  t.message_sent_to_model as student_message, t.pii_flag, t.text_shown, t.outcome, t.regenerations, t.guard_hits,
  t.sent_at, t.shown_at, t.provider, t.model, t.tokens_in, t.tokens_out, t.latency_ms, t.via_backup,
  (select tc.name || ' v' || tc.version from public.tutor_configs tc where tc.config_id = t.config_id) as tutor_version,
  (select tc.content_hash from public.tutor_configs tc where tc.config_id = t.config_id) as tutor_hash,
  (select count(*) from public.ui_events u where u.turn_id = t.turn_id and u.type = 'chat_copy') as copies_from_turn
from public.chat_turns t join public.attempts a using (attempt_id) join public.sessions s using (session_id)
where app_private.included(a.student_code);

-- Every try, including blocked replies (research team only).
create view public.v_chat_tries with (security_invoker = true) as
select a.student_code, t.turn_id, t.turn_number, (x.value ->> 'try')::integer as try_number,
  x.value ->> 'raw' as raw_output, (x.value -> 'guard' ->> 'passed')::boolean as guard_passed,
  x.value -> 'guard' -> 'reasons' as guard_reasons, x.value ->> 'error' as error,
  (x.value ->> 'latency_ms')::integer as latency_ms
from public.chat_turns t join public.attempts a using (attempt_id), jsonb_array_elements(t.tries) x
where app_private.included(a.student_code);

create view public.v_answer_events with (security_invoker = true) as
select a.student_code, e.attempt_id, e.item_id, e.type, e.value_snapshot, e.char_count, e.client_time, e.server_time
from public.answer_events e join public.attempts a using (attempt_id)
where app_private.included(a.student_code);

create view public.v_ui_events with (security_invoker = true) as
select a.student_code, u.attempt_id, u.type, u.turn_id, u.copied_text, u.detail, u.client_time, u.server_time
from public.ui_events u join public.attempts a using (attempt_id)
where app_private.included(a.student_code);

create view public.v_final_answers with (security_invoker = true) as
select a.student_code, fa.attempt_id, fa.item_id, i.form, i.type, i.number, fa.response, fa.auto_score, fa.final_score, i.max_score
from public.final_answers fa join public.attempts a using (attempt_id) join public.test_items i using (item_id)
where app_private.included(a.student_code);

create view public.v_questionnaire_long with (security_invoker = true) as
select q.student_code, q.round_id, q.instrument_id, q.item_code, q.value, q.missing_reason, q.source,
  it.construct, it.subscale, it.reverse_scored
from public.questionnaire_responses q
join public.items it on it.instrument_id = q.instrument_id and it.item_code = q.item_code
where app_private.included(q.student_code);

create view public.v_paper_scores with (security_invoker = true) as
select pr.student_code, pr.item_id, i.passage_id, p.genre, i.type, i.number, i.cognitive_level, i.max_score,
  case when i.type = 'sa' then (select avg(r.score) from public.sa_ratings r
          where r.student_code = pr.student_code and r.item_id = pr.item_id and r.source = 'paper' and r.score is not null)
       else pr.score end as score
from public.paper_responses pr join public.test_items i using (item_id) join public.passages p using (passage_id)
where pr.entry_round = 1 and app_private.included(pr.student_code);

create view public.v_paper_double_entry with (security_invoker = true) as
select a.student_code, a.item_id, a.raw_response as entry1, b.raw_response as entry2,
  coalesce(a.raw_response, '') is distinct from coalesce(b.raw_response, '') as mismatch
from public.paper_responses a join public.paper_responses b
  on a.student_code = b.student_code and a.item_id = b.item_id and a.entry_round = 1 and b.entry_round = 2;

create view public.v_ratings with (security_invoker = true) as
select r.student_code, r.item_id, r.source, r.rater_id, r.score, r.rating_round, r.is_reliability_sample, r.rated_at
from public.sa_ratings r where app_private.included(r.student_code);

create view public.v_coding with (security_invoker = true) as
select pc.turn_id, pc.coding_round, pc.coder_id, pc.code, ca.is_reliability_sample,
  f.code as final_code, a.student_code
from public.prompt_codes pc
join public.coding_assignments ca on ca.turn_id = pc.turn_id and ca.coder_id = pc.coder_id and ca.coding_round = pc.coding_round
join public.chat_turns t on t.turn_id = pc.turn_id join public.attempts a on a.attempt_id = t.attempt_id
left join public.prompt_codes_final f on f.turn_id = pc.turn_id and f.coding_round = pc.coding_round
where app_private.included(a.student_code);

create view public.v_participants_export with (security_invoker = true) as
select p.student_code, p.class_code, c.school_code, sc.type as school_type, sc.setting as school_setting,
  p.first_wave, p.gender, cv.prior_lit_grade, cv.grade_scale
from public.participants p
left join public.classes c using (class_code)
left join public.schools sc on sc.school_code = c.school_code
left join public.covariates cv on cv.student_code = p.student_code
where app_private.included(p.student_code);

grant select on public.v_task_results, public.v_chat_log, public.v_chat_tries, public.v_answer_events, public.v_ui_events,
  public.v_final_answers, public.v_questionnaire_long, public.v_paper_scores, public.v_paper_double_entry,
  public.v_ratings, public.v_coding, public.v_participants_export to authenticated;
revoke all on public.v_task_results, public.v_chat_log, public.v_chat_tries, public.v_answer_events, public.v_ui_events,
  public.v_final_answers, public.v_questionnaire_long, public.v_paper_scores, public.v_paper_double_entry,
  public.v_ratings, public.v_coding, public.v_participants_export from anon;

grant execute on function public.open_session(uuid), public.close_session(uuid), public.set_backup_active(uuid, boolean),
  public.session_live_counts(uuid), public.class_summary(text), public.assign_coding(uuid[], numeric, smallint),
  public.coder_queue(), public.save_prompt_code(uuid, smallint, text, text, text), public.coding_agreement(smallint),
  public.assign_ratings(uuid[], text, numeric), public.rater_queue(), public.save_rating(uuid, numeric),
  public.rating_agreement(text), public.round_matching_report() to authenticated;
revoke execute on all functions in schema public from anon;
