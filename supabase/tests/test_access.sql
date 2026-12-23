-- Access-rule and workflow checks. Runs after the migrations and the seed.
-- Each block raises an exception (and stops the run) if a check fails.

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'pi@example.org'),
  ('00000000-0000-0000-0000-000000000002', 'team@example.org'),
  ('00000000-0000-0000-0000-000000000003', 'teacher@example.org'),
  ('00000000-0000-0000-0000-000000000004', 'coder1@example.org'),
  ('00000000-0000-0000-0000-000000000005', 'coder2@example.org'),
  ('00000000-0000-0000-0000-000000000006', 'entry@example.org'),
  ('00000000-0000-0000-0000-000000000007', 'other-teacher@example.org'),
  ('00000000-0000-0000-0000-000000000008', 'rater1@example.org');
insert into public.staff_users (user_id, email, role, teacher_code, class_scope) values
  ('00000000-0000-0000-0000-000000000001', 'pi@example.org', 'pi', null, '{}'),
  ('00000000-0000-0000-0000-000000000002', 'team@example.org', 'team', null, '{}'),
  ('00000000-0000-0000-0000-000000000003', 'teacher@example.org', 'teacher', 'TDEMO', '{}'),
  ('00000000-0000-0000-0000-000000000004', 'coder1@example.org', 'coder', null, '{}'),
  ('00000000-0000-0000-0000-000000000005', 'coder2@example.org', 'coder', null, '{}'),
  ('00000000-0000-0000-0000-000000000006', 'entry@example.org', 'data_entry', null, '{DEMO-11A1}'),
  ('00000000-0000-0000-0000-000000000007', 'other-teacher@example.org', 'teacher', 'T99', '{}'),
  ('00000000-0000-0000-0000-000000000008', 'rater1@example.org', 'rater', null, '{}');

-- Simulate a finished logged task for one demo student (service-role work).
do $$
declare a uuid; s uuid; t uuid;
begin
  select session_id into s from public.sessions where class_code = 'DEMO-11A1' and kind = 'task';
  insert into public.attempts (student_code, session_id, form_id, part1_started_at, part1_submitted_at, part2_started_at, part2_submitted_at)
  values ('D0001-DEM', s, 'DEMO-VI', now() - interval '40 min', now() - interval '15 min', now() - interval '15 min', now())
  returning attempt_id into a;
  insert into public.final_answers (attempt_id, item_id, response) values
    (a, 'DEMO-VI-LIT-1', 'B'), (a, 'DEMO-VI-LIT-2', 'A'), (a, 'DEMO-VI-LIT-3', 'Chiếc đèn là kỷ niệm.'),
    (a, 'DEMO-VI-INF-1', 'C'), (a, 'DEMO-VI-INF-2', 'B');
  insert into public.chat_turns (attempt_id, turn_number, item_tag, student_message, message_sent_to_model, outcome, text_shown, tries, regenerations, guard_hits)
  values (a, 1, 'DEMO-VI-LIT-1', 'Đáp án câu 1 là gì?', 'Đáp án câu 1 là gì?', 'passed', 'Mình không thể cho đáp án...',
          '[{"try":1,"raw":"Đáp án là B","guard":{"passed":false}},{"try":2,"raw":"Mình không thể cho đáp án...","guard":{"passed":true}}]', 1, 1)
  returning turn_id into t;
  insert into public.chat_turns (attempt_id, turn_number, student_message, message_sent_to_model, outcome, text_shown)
  values (a, 2, 'Từ "run run" nghĩa là gì?', 'Từ "run run" nghĩa là gì?', 'passed', 'Gợi ý...');
  insert into public.ui_events (attempt_id, type, turn_id, copied_text) values (a, 'chat_copy', t, 'Mình không thể');
  if (select auto_score from public.final_answers where attempt_id = a and item_id = 'DEMO-VI-LIT-1') <> 1 then
    raise exception 'MC auto-score failed';
  end if;
  if (select auto_score from public.final_answers where attempt_id = a and item_id = 'DEMO-VI-LIT-2') <> 0 then
    raise exception 'MC auto-score (wrong answer) failed';
  end if;
end $$;

-- anon can read nothing --------------------------------------------------------
set role anon;
do $$
begin
  begin
    perform 1 from public.participants limit 1;
    raise exception 'FAIL: anon could read participants';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- MFA requirement: aal1 session gets no access --------------------------------
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
select set_config('request.jwt.claims', '{"aal":"aal1"}', false);
do $$
begin
  if (select count(*) from public.participants) <> 0 then raise exception 'FAIL: PI without second factor saw data'; end if;
end $$;
select set_config('request.jwt.claims', '{"aal":"aal2"}', false);

-- PI ---------------------------------------------------------------------------
do $$
declare n integer; codes text[];
begin
  select count(*) into n from public.participants;
  if n < 3 then raise exception 'FAIL: PI cannot read participants'; end if;
  select array_agg(c) into codes from public.generate_codes('DEMO-11A1', 5, 'S') c;
  if array_length(codes, 1) <> 5 or codes[1] !~ '^S0001-[A-Z2-9]{3}$' then raise exception 'FAIL: code format %', codes; end if;
  if (select count(*) from public.audit_log where action = 'generate_codes') < 1 then raise exception 'FAIL: no audit row'; end if;
end $$;

-- Codebook upload (what the console sends): PI creates an instrument and upserts items,
-- then imports answers against it; a second upload updates items by code.
do $$
declare res json;
begin
  insert into public.instruments (instrument_id, version, title_en) values ('Q-UPLOAD', '1.0', 'Upload test')
  on conflict (instrument_id) do update set version = excluded.version;
  insert into public.items (instrument_id, item_code, part, sort_order, text_en, response_kind, scale_min, scale_max,
    scale_labels_vi, scale_labels_en, choices, reverse_scored, is_marker)
  values ('Q-UPLOAD', 'A1', 'A', 1, 'Gender', 'choice', 1, 3, null, null,
          '[{"value":1,"label_vi":"Nam","label_en":"Male"},{"value":2,"label_vi":"Nữ","label_en":"Female"},{"value":3,"label_vi":"Không","label_en":"Prefer not"}]', false, false),
         ('Q-UPLOAD', 'B1', 'B', 2, 'I enjoy reading.', 'likert', 1, 4, array['a','b','c','d'], array['a','b','c','d'], null, true, false)
  on conflict (instrument_id, item_code) do update set text_en = excluded.text_en, scale_max = excluded.scale_max;
  insert into public.items (instrument_id, item_code, part, sort_order, text_en, response_kind, scale_min, scale_max)
  values ('Q-UPLOAD', 'B1', 'B', 2, 'I enjoy reading new texts.', 'likert', 1, 5)
  on conflict (instrument_id, item_code) do update set text_en = excluded.text_en, scale_max = excluded.scale_max;
  if (select scale_max from public.items where instrument_id = 'Q-UPLOAD' and item_code = 'B1') <> 5 then
    raise exception 'FAIL: codebook re-upload did not update the item';
  end if;
  res := public.commit_questionnaire_import('PILOT-Q', 'Q-UPLOAD', 'answers.csv', 'hash-upload-test', '{}'::jsonb,
    '[{"student_code":"D0001-DEM","values":{"A1":"2","B1":"5"}},{"student_code":"D0002-DEM","values":{"A1":"4","B1":""}}]'::jsonb);
  if (res->>'rows_accepted')::int <> 1 or (res->>'rows_read')::int <> 2 then raise exception 'FAIL: import result %', res; end if;
  if (select count(*) from public.items where instrument_id = 'Q-SAMPLE') <> 9 then raise exception 'FAIL: sample questionnaire not seeded'; end if;
  delete from public.questionnaire_responses where instrument_id = 'Q-UPLOAD';
  delete from public.questionnaire_imports where instrument_id = 'Q-UPLOAD';
  delete from public.items where instrument_id = 'Q-UPLOAD';
  delete from public.instruments where instrument_id = 'Q-UPLOAD';
end $$;

-- Freezing: frozen versions cannot be edited; main sessions need frozen versions.
do $$
declare cid uuid; new_id uuid;
begin
  select config_id into cid from public.tutor_configs where name = 'tutor-en' and version = 1;
  begin
    insert into public.sessions (class_code, round_id, kind, form_id, config_id)
    select 'DEMO-11A1', 'MAIN-TASK', 'task', 'DEMO-EN', cid;
    raise exception 'FAIL: main session accepted an unfrozen tutor version';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  perform public.freeze_tutor_config(cid);
  begin
    update public.tutor_configs set system_prompt = 'changed' where config_id = cid;
    raise exception 'FAIL: frozen tutor version was edited';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  new_id := public.copy_tutor_config(cid);
  if (select version from public.tutor_configs where config_id = new_id) <> 2 then raise exception 'FAIL: copy version'; end if;
  insert into public.sessions (class_code, round_id, kind, form_id, config_id)
  select 'DEMO-11A1', 'MAIN-TASK', 'task', 'DEMO-EN', cid;
end $$;

-- Consent: no grade without the grades flag ------------------------------------
do $$
begin
  begin
    insert into public.covariates (student_code, prior_lit_grade) values ('D0002-DEM', 8.5);
    raise exception 'FAIL: grade stored without consent';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  update public.participants set grades_consent = true where student_code = 'D0002-DEM';
  insert into public.covariates (student_code, prior_lit_grade) values ('D0002-DEM', 8.5);
end $$;

-- Coding assignment -------------------------------------------------------------
do $$
declare r json;
begin
  r := public.assign_coding(array['00000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000005']::uuid[], 1.0, 1::smallint);
  if (r ->> 'turns_assigned')::int <> 2 then raise exception 'FAIL: coding assignment %', r; end if;
end $$;

-- Exports and reports run -------------------------------------------------------
do $$
begin
  if (select part1_score from public.v_task_results where student_code = 'D0001-DEM') is null then raise exception 'FAIL: task results view'; end if;
  if (select chat_copy_events from public.v_task_results where student_code = 'D0001-DEM') <> 1 then raise exception 'FAIL: copy count'; end if;
  if (select count(*) from public.v_chat_tries) <> 2 then raise exception 'FAIL: chat tries view'; end if;
  perform public.round_matching_report();
  perform public.class_summary('DEMO-11A1');
end $$;

-- Withdrawal removes a student from every export ---------------------------------
do $$
begin
  perform public.withdraw_student('D0001-DEM', 'sealed');
  if exists (select 1 from public.v_task_results where student_code = 'D0001-DEM') then raise exception 'FAIL: withdrawn student exported'; end if;
  update public.participants set status = 'active', withdrawn_at = null, withdrawal_handling = null where student_code = 'D0001-DEM';
end $$;

-- Research team: read but not write ----------------------------------------------
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);
do $$
begin
  if (select count(*) from public.v_chat_log) <> 2 then raise exception 'FAIL: team cannot read chat log'; end if;
  update public.passages set title = 'x';
  if exists (select 1 from public.passages where title = 'x') then raise exception 'FAIL: team edited content'; end if;
  -- the team may create student accounts (checked further down)
end $$;

-- Teacher: counts and class summary only -------------------------------------------
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', false);
do $$
declare s uuid; r json;
begin
  if (select count(*) from public.participants) <> 0 then raise exception 'FAIL: teacher saw participants'; end if;
  if (select count(*) from public.chat_turns) <> 0 then raise exception 'FAIL: teacher saw chat'; end if;
  if (select count(*) from public.v_task_results) <> 0 then raise exception 'FAIL: teacher saw results'; end if;
  select session_id into s from public.sessions where class_code = 'DEMO-11A1' and round_id = 'PILOT-TASK';
  if s is null then raise exception 'FAIL: teacher cannot list own session'; end if;
  r := public.open_session(s);
  if length(r ->> 'pin') <> 6 then raise exception 'FAIL: PIN %', r; end if;
  r := public.session_live_counts(s);
  if (r ->> 'submitted')::int <> 1 then raise exception 'FAIL: live counts %', r; end if;
  r := public.class_summary('DEMO-11A1');
  if (r ->> 'suppressed')::boolean is not true then raise exception 'FAIL: small group not suppressed %', r; end if;
  begin
    perform public.open_session((select session_id from public.sessions where round_id = 'MAIN-TASK' limit 1));
    raise exception 'FAIL: teacher opened a session not allowed for teachers';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
end $$;

-- A teacher of another class sees nothing --------------------------------------------
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000007', false);
do $$
begin
  if (select count(*) from public.sessions) <> 0 then raise exception 'FAIL: other teacher saw sessions'; end if;
  begin
    perform public.session_live_counts((select session_id from public.sessions limit 1));
  exception when others then null;
  end;
end $$;

-- Coder: blind queue only ----------------------------------------------------------------
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000004', false);
do $$
declare t uuid;
begin
  if (select count(*) from public.chat_turns) <> 0 then raise exception 'FAIL: coder read chat_turns directly'; end if;
  select turn_id into t from public.coder_queue() limit 1;
  if t is null then raise exception 'FAIL: coder queue empty'; end if;
  perform public.save_prompt_code(t, 1::smallint, 'HS-0.1', 'executive');
  begin
    perform public.save_prompt_code(t, 1::smallint, 'HS-0.1', 'not-a-code');
    raise exception 'FAIL: unknown code accepted';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
end $$;

-- Data entry: own classes, paper items only -------------------------------------------------
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000006', false);
do $$
begin
  if (select count(*) from public.participants) = 0 then raise exception 'FAIL: data entry cannot see class codes'; end if;
  if (select count(*) from public.chat_turns) <> 0 then raise exception 'FAIL: data entry saw chat'; end if;
  if (select count(*) from public.questionnaire_responses) <> 0 then raise exception 'FAIL: data entry saw questionnaires'; end if;
end $$;

-- Questionnaire versions: copy, delete one or many questions, lock, delete version ----------
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
do $$
declare n integer; res json;
begin
  perform public.new_instrument_version('Q-SAMPLE', 'Q-SAMPLE-v2', '2.0', 'test copy');
  if (select count(*) from public.items where instrument_id = 'Q-SAMPLE-v2') <> 9 then raise exception 'FAIL: version copy items'; end if;
  if (select family || '/' || status || '/' || based_on from public.instruments where instrument_id = 'Q-SAMPLE-v2') <> 'Q-SAMPLE/draft/Q-SAMPLE' then
    raise exception 'FAIL: version family/status';
  end if;
  begin
    perform public.new_instrument_version('Q-SAMPLE', 'Q-SAMPLE-v2', '2.1');
    raise exception 'FAIL: duplicate version ID accepted';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if;
  end;
  n := public.delete_items('Q-SAMPLE-v2', array['B1']);
  if n <> 1 then raise exception 'FAIL: single delete %', n; end if;
  n := public.delete_items('Q-SAMPLE-v2', array['C1', 'C2', 'NOPE']);
  if n <> 2 then raise exception 'FAIL: bulk delete %', n; end if;
  if (select count(*) from public.items where instrument_id = 'Q-SAMPLE-v2') <> 6 then raise exception 'FAIL: items left after deletes'; end if;
  -- a single question can still be added to a draft
  insert into public.items (instrument_id, item_code, part, sort_order, text_en, scale_labels_en)
  values ('Q-SAMPLE-v2', 'B9', 'B', 99, 'New question', array['1','2','3','4','5']);
  update public.instruments set locked = true where instrument_id = 'Q-SAMPLE-v2';
  begin
    perform public.delete_items('Q-SAMPLE-v2', array['B2']);
    raise exception 'FAIL: deleted from a locked version';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if;
  end;
  begin
    update public.items set text_en = 'changed' where instrument_id = 'Q-SAMPLE-v2' and item_code = 'B2';
    raise exception 'FAIL: edited a locked version';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if;
  end;
  update public.instruments set locked = false where instrument_id = 'Q-SAMPLE-v2';
  -- questions with answers cannot be deleted, and nor can the version
  res := public.commit_questionnaire_import('PILOT-Q', 'Q-SAMPLE-v2', 'v2.csv', 'hash-v2-test', '{}'::jsonb,
    '[{"student_code":"D0001-DEM","values":{"B2":"3"}}]'::jsonb);
  if (res->>'rows_accepted')::int <> 1 then raise exception 'FAIL: v2 import %', res; end if;
  begin
    perform public.delete_items('Q-SAMPLE-v2', array['B2', 'B3']);
    raise exception 'FAIL: deleted a question that has answers';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    if sqlerrm not like '%B2%' then raise exception 'FAIL: message does not name the answered question: %', sqlerrm; end if;
  end;
  begin
    perform public.delete_instrument_version('Q-SAMPLE-v2');
    raise exception 'FAIL: deleted a version that has answers';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if;
  end;
  delete from public.questionnaire_responses where instrument_id = 'Q-SAMPLE-v2';
  delete from public.questionnaire_imports where instrument_id = 'Q-SAMPLE-v2';
  perform public.delete_instrument_version('Q-SAMPLE-v2');
  if exists (select 1 from public.instruments where instrument_id = 'Q-SAMPLE-v2') then raise exception 'FAIL: version not deleted'; end if;
  if (select count(*) from public.items where instrument_id = 'Q-SAMPLE') <> 9 then raise exception 'FAIL: original version changed'; end if;
end $$;

-- Team cannot manage versions (read-only) ----------------------------------------------
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);
do $$
begin
  begin
    perform public.new_instrument_version('Q-SAMPLE', 'Q-TEAM', '9');
    raise exception 'FAIL: team made a questionnaire version';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if;
  end;
end $$;

-- Student accounts: PI, team, coder and rater can create; teacher and data entry cannot --
do $$
declare codes text[];
begin
  -- team (still signed in from the block above)
  select array_agg(c) into codes from public.generate_codes('DEMO-11A1', 2, 'T') c;
  if array_length(codes, 1) <> 2 or codes[1] !~ '^T0001-[A-Z2-9]{3}$' then raise exception 'FAIL: team account codes %', codes; end if;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000004', false);
do $$
declare codes text[]; n integer;
begin
  select array_agg(c) into codes from public.create_student_accounts('DEMO-11A1', array['S0500', ' s0501 ', 'S0500']) c;
  if array_length(codes, 1) <> 2 or codes[1] !~ '^S0500-[A-Z2-9]{3}$' or codes[2] !~ '^S0501-' then raise exception 'FAIL: coder chosen IDs %', codes; end if;
  begin
    perform public.create_student_accounts('DEMO-11A1', array['S0500']);
    raise exception 'FAIL: an ID was used twice';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if;
  end;
  begin
    perform public.create_student_accounts('DEMO-11A1', array['BAD-1']);
    raise exception 'FAIL: malformed ID accepted';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if;
  end;
  select count(*) into n from public.generate_codes('DEMO-11A1', 1, 'S');
  if n <> 1 then raise exception 'FAIL: coder generate'; end if;
  if (select count(*) from public.list_student_accounts('DEMO-11A1')) < 5 then raise exception 'FAIL: coder cannot list accounts'; end if;
  if (select count(*) from public.list_account_classes()) < 1 then raise exception 'FAIL: coder cannot list classes'; end if;
  -- coders still cannot read the participants table itself (consent flags and so on)
  if (select count(*) from public.participants) <> 0 then raise exception 'FAIL: coder read participants'; end if;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000008', false);
do $$
declare n integer;
begin
  select count(*) into n from public.create_student_accounts('DEMO-11A1', array['R0001']);
  if n <> 1 then raise exception 'FAIL: rater could not create an account'; end if;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', false);
do $$
begin
  begin
    perform public.generate_codes('DEMO-11A1', 1, 'S');
    raise exception 'FAIL: teacher created an account';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if;
  end;
  begin
    perform public.create_student_accounts('DEMO-11A1', array['S0900']);
    raise exception 'FAIL: teacher created a chosen-ID account';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if;
  end;
  if (select count(*) from public.list_student_accounts(null)) <> 0 then raise exception 'FAIL: teacher listed accounts'; end if;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000006', false);
do $$
begin
  begin
    perform public.generate_codes('DEMO-11A1', 1, 'S');
    raise exception 'FAIL: data entry created an account';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if;
  end;
end $$;

-- Grading short answers: PI, team and the class teacher; nobody else ------------------
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
do $$
declare a uuid; n integer;
begin
  select attempt_id into a from public.sa_grading_list(null, 'DEMO-11A1', 'DEMO-VI-LIT-3', false) limit 1;
  if a is null then raise exception 'FAIL: PI cannot list the short answer'; end if;
  if (select count(*) from public.sa_grading_list(null, null, null, true)) < 1 then raise exception 'FAIL: ungraded list empty'; end if;
  perform public.grade_short_answer(a, 'DEMO-VI-LIT-3', 2);
  if (select final_score from public.final_answers where attempt_id = a and item_id = 'DEMO-VI-LIT-3') <> 2 then raise exception 'FAIL: grade not saved'; end if;
  if (select grade_source from public.final_answers where attempt_id = a and item_id = 'DEMO-VI-LIT-3') <> 'direct' then raise exception 'FAIL: grade source'; end if;
  if (select part1_score from public.v_task_results where attempt_id = a) <> 3 then raise exception 'FAIL: grade not in results (% )', (select part1_score from public.v_task_results where attempt_id = a); end if;
  if exists (select 1 from public.sa_grading_list(null, 'DEMO-11A1', 'DEMO-VI-LIT-3', true) where attempt_id = a) then raise exception 'FAIL: graded answer still listed as ungraded'; end if;
  begin
    perform public.grade_short_answer(a, 'DEMO-VI-LIT-3', 3);
    raise exception 'FAIL: score above the maximum accepted';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if;
  end;
  begin
    perform public.grade_short_answer(a, 'DEMO-VI-LIT-1', 1);
    raise exception 'FAIL: multiple-choice item graded by hand';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if;
  end;
  select count(*) into n from public.audit_log where action = 'grade';
  if n < 1 then raise exception 'FAIL: grade not audited'; end if;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);
do $$
declare a uuid;
begin
  select attempt_id into a from public.sa_grading_list(null, 'DEMO-11A1', 'DEMO-VI-LIT-3', false) limit 1;
  if a is null then raise exception 'FAIL: team cannot list short answers'; end if;
  perform public.grade_short_answer(a, 'DEMO-VI-LIT-3', 1.5);
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', false);
do $$
declare a uuid; g text;
begin
  select attempt_id, graded_by_label into a, g from public.sa_grading_list(null, null, 'DEMO-VI-LIT-3', false) limit 1;
  if a is null then raise exception 'FAIL: class teacher cannot list short answers'; end if;
  if g <> 'team@example.org' then raise exception 'FAIL: grader label %', g; end if;
  perform public.grade_short_answer(a, 'DEMO-VI-LIT-3', 2);
  -- the teacher still sees no individual results table
  if (select count(*) from public.v_task_results) <> 0 then raise exception 'FAIL: teacher saw results'; end if;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000007', false);
do $$
declare a uuid;
begin
  if (select count(*) from public.sa_grading_list(null, null, null, false)) <> 0 then raise exception 'FAIL: other teacher listed answers'; end if;
  select fa.attempt_id into a from public.final_answers fa limit 1;
  if a is not null then raise exception 'FAIL: other teacher read final answers'; end if;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000004', false);
do $$
begin
  if (select count(*) from public.sa_grading_list(null, null, null, false)) <> 0 then raise exception 'FAIL: coder listed answers'; end if;
  begin
    perform public.grade_short_answer(gen_random_uuid(), 'DEMO-VI-LIT-3', 1);
    raise exception 'FAIL: coder graded';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
select set_config('request.jwt.claim.sub', '', false);

-- anon cannot call any function --------------------------------------------------
set role anon;
do $$
begin
  begin
    perform public.whoami();
    raise exception 'FAIL: anon could call whoami';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.create_student_accounts('DEMO-11A1', array['S0999']);
    raise exception 'FAIL: anon could create an account';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.set_backup_code('D0001-DEM', 'X12');
    raise exception 'FAIL: anon could set a backup code';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- the student service can set a backup code once, as a hash -----------------------
set role service_role;
select public.set_backup_code('D0003-DEM', 'm 7q');
reset role;
do $$
declare h text;
begin
  select self_code_hash into h from public.participants where student_code = 'D0003-DEM';
  if h is null or length(h) <> 64 then raise exception 'FAIL: backup code not hashed'; end if;
end $$;

-- A later blinded rating does not overwrite a direct grade; clearing a grade works ----
do $$
declare a uuid;
begin
  select fa.attempt_id into a from public.final_answers fa where fa.item_id = 'DEMO-VI-LIT-3' limit 1;
  insert into public.sa_ratings (student_code, item_id, source, response_text, rater_id, score, rated_at)
  values ('D0001-DEM', 'DEMO-VI-LIT-3', 'task', 'x', '00000000-0000-0000-0000-000000000008', 0, now());
  if (select final_score from public.final_answers where attempt_id = a and item_id = 'DEMO-VI-LIT-3') <> 2 then
    raise exception 'FAIL: rating overwrote the direct grade';
  end if;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
select set_config('request.jwt.claims', '{"aal":"aal2"}', false);
do $$
declare a uuid;
begin
  select attempt_id into a from public.sa_grading_list(null, null, 'DEMO-VI-LIT-3', false) limit 1;
  perform public.grade_short_answer(a, 'DEMO-VI-LIT-3', null);
  if (select final_score from public.final_answers where attempt_id = a and item_id = 'DEMO-VI-LIT-3') is not null then raise exception 'FAIL: grade not cleared'; end if;
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);
