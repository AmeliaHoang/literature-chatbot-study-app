-- Grading short answers from the logged task directly, by the principal
-- investigator, the research team (who run the sessions at school) and the
-- class's own teacher. A direct grade is the final score; the blinded rater
-- workflow still runs for the reliability sample, but no longer overwrites a
-- direct grade.

alter table public.final_answers
  add column if not exists graded_by uuid references public.staff_users (user_id),
  add column if not exists graded_at timestamptz,
  add column if not exists grade_source text check (grade_source in ('direct', 'ratings'));

-- Rated short answers flow back into final_answers, unless someone graded them directly.
create or replace function app_private.rating_to_final() returns trigger
language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  if new.source = 'task' and new.score is not null then
    update public.final_answers fa
       set final_score = (select avg(score) from public.sa_ratings r
                           where r.student_code = new.student_code and r.item_id = new.item_id
                             and r.source = 'task' and r.score is not null),
           grade_source = 'ratings'
      from public.attempts a
     where fa.attempt_id = a.attempt_id and a.student_code = new.student_code and fa.item_id = new.item_id
       and fa.grade_source is distinct from 'direct';
  end if;
  return new;
end $$;

create or replace function app_private.can_grade() returns boolean
language sql stable security definer
set search_path = public, pg_temp
as $$
  select coalesce(app_private.staff_role() in ('pi', 'team', 'teacher'), false)
$$;

-- Short answers to grade: submitted parts only, consenting students only, and
-- for a teacher only their own classes. Student codes, never names.
create or replace function public.sa_grading_list(
  p_round text default null,
  p_class text default null,
  p_item text default null,
  p_only_ungraded boolean default false
)
returns table (
  attempt_id uuid, student_code text, class_code text, round_id text, form_id text,
  item_id text, item_number integer, part text, stem text, rubric text, model_answer text,
  max_score numeric, response text, final_score numeric, grade_source text,
  graded_by_label text, graded_at timestamptz
)
language sql stable security definer
set search_path = public, pg_temp
as $$
  select a.attempt_id, a.student_code, s.class_code, s.round_id, a.form_id,
         i.item_id, i.number, case i.form when 'task_part1' then 'part1' else 'part2' end,
         i.stem, i.rubric, i.model_answer, i.max_score, fa.response, fa.final_score, fa.grade_source,
         coalesce(su.display_label, su.email), fa.graded_at
    from public.final_answers fa
    join public.attempts a on a.attempt_id = fa.attempt_id
    join public.sessions s on s.session_id = a.session_id
    join public.test_items i on i.item_id = fa.item_id
    left join public.staff_users su on su.user_id = fa.graded_by
   where app_private.can_grade()
     and app_private.can_access_class(s.class_code)
     and app_private.included(a.student_code)
     and i.type = 'sa'
     and ((i.form = 'task_part1' and a.part1_submitted_at is not null)
       or (i.form = 'task_part2' and a.part2_submitted_at is not null))
     and (p_round is null or s.round_id = p_round)
     and (p_class is null or s.class_code = p_class)
     and (p_item is null or i.item_id = p_item)
     and (not p_only_ungraded or fa.final_score is null)
   order by s.class_code, a.student_code, i.form, i.number
$$;

-- Save, change or clear one grade. Returns the saved score.
create or replace function public.grade_short_answer(p_attempt_id uuid, p_item_id text, p_score numeric)
returns numeric
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_class text;
  v_student text;
  v_max numeric;
  v_type text;
  v_old numeric;
begin
  if not app_private.can_grade() then
    raise exception 'Only the principal investigator, the research team or the class teacher can grade.'
      using errcode = 'insufficient_privilege';
  end if;
  select s.class_code, a.student_code into v_class, v_student
    from public.attempts a join public.sessions s on s.session_id = a.session_id
   where a.attempt_id = p_attempt_id;
  if v_class is null then raise exception 'No such attempt.'; end if;
  if not app_private.can_access_class(v_class) then
    raise exception 'You can grade only your own classes.' using errcode = 'insufficient_privilege';
  end if;
  if not app_private.included(v_student) then
    raise exception 'This student has withdrawn or has not consented.';
  end if;
  select type, max_score into v_type, v_max from public.test_items where item_id = p_item_id;
  if v_type is distinct from 'sa' then raise exception 'Only short-answer questions are graded here.'; end if;
  if p_score is not null and (p_score < 0 or p_score > v_max) then
    raise exception 'The score must be between 0 and %.', v_max;
  end if;
  select final_score into v_old from public.final_answers where attempt_id = p_attempt_id and item_id = p_item_id;
  if not found then raise exception 'This student has no answer to that question.'; end if;

  update public.final_answers
     set final_score = p_score,
         grade_source = case when p_score is null then null else 'direct' end,
         graded_by = case when p_score is null then null else auth.uid() end,
         graded_at = case when p_score is null then null else now() end
   where attempt_id = p_attempt_id and item_id = p_item_id;

  perform app_private.audit('grade', 'final_answers', p_attempt_id::text || '/' || p_item_id,
    jsonb_build_object('old', v_old, 'new', p_score));
  return p_score;
end $$;

revoke all on function public.sa_grading_list(text, text, text, boolean) from public, anon;
revoke all on function public.grade_short_answer(uuid, text, numeric) from public, anon;
grant execute on function public.sa_grading_list(text, text, text, boolean) to authenticated;
grant execute on function public.grade_short_answer(uuid, text, numeric) to authenticated;
