-- Row-level security. Students have no database access at all (they go
-- through edge functions with the service role). The anon key can read
-- nothing. Each staff role gets only what its page needs.

do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    -- The principal investigator can do everything.
    execute format('create policy pi_all on public.%I for all to authenticated using (app_private.is_pi()) with check (app_private.is_pi())', t);
  end loop;
end $$;

-- Research team: read-only on research data (not student tokens).
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public'
           and tablename not in ('student_tokens') loop
    execute format('create policy team_read on public.%I for select to authenticated using (app_private.staff_role() = ''team'')', t);
  end loop;
end $$;

-- Everyone on staff: own row, settings, schemes and the guidance hub.
create policy own_row on public.staff_users for select to authenticated using (user_id = auth.uid());
create policy staff_read on public.app_settings for select to authenticated using (app_private.staff_role() is not null);
create policy staff_read on public.coding_schemes for select to authenticated using (app_private.staff_role() is not null);
create policy staff_read on public.guides for select to authenticated
  using (app_private.staff_role()::text = any (audience) or app_private.is_research());
create policy staff_read on public.waves for select to authenticated using (app_private.staff_role() is not null);
create policy staff_read on public.rounds for select to authenticated using (app_private.staff_role() is not null);
create policy staff_read on public.schools for select to authenticated using (app_private.staff_role() is not null);

-- Teachers and data entry: their own classes only.
create policy scoped_read on public.classes for select to authenticated
  using (app_private.staff_role() in ('teacher', 'data_entry') and app_private.can_access_class(class_code));

-- Teachers: their sessions (to list and control them) and incident notes.
create policy teacher_read on public.sessions for select to authenticated
  using (app_private.staff_role() = 'teacher' and app_private.can_access_class(class_code));
create policy teacher_insert on public.session_incidents for insert to authenticated
  with check (app_private.staff_role() = 'teacher'
    and exists (select 1 from public.sessions s where s.session_id = session_incidents.session_id and app_private.can_access_class(s.class_code)));
create policy teacher_read on public.session_incidents for select to authenticated
  using (app_private.staff_role() = 'teacher' and reported_by = auth.uid());

-- Data entry: codes of their classes (code only, no other columns are sensitive),
-- the paper-test items, and their own entries.
create policy data_entry_read on public.participants for select to authenticated
  using (app_private.staff_role() = 'data_entry' and status = 'active' and app_private.can_access_class(class_code));
create policy data_entry_read on public.passages for select to authenticated
  using (app_private.staff_role() = 'data_entry'
    and exists (select 1 from public.test_items i where i.passage_id = passages.passage_id and i.form = 'paper'));
create policy data_entry_read on public.test_items for select to authenticated
  using (app_private.staff_role() = 'data_entry' and form = 'paper');
create policy data_entry_rw on public.paper_responses for all to authenticated
  using (app_private.staff_role() = 'data_entry' and entered_by = auth.uid()
    and exists (select 1 from public.participants p where p.student_code = paper_responses.student_code and app_private.can_access_class(p.class_code)))
  with check (app_private.staff_role() = 'data_entry' and entered_by = auth.uid()
    and exists (select 1 from public.participants p where p.student_code = paper_responses.student_code and app_private.can_access_class(p.class_code)));
create policy data_entry_rw on public.covariates for all to authenticated
  using (app_private.staff_role() = 'data_entry' and entered_by = auth.uid()
    and exists (select 1 from public.participants p where p.student_code = covariates.student_code and app_private.can_access_class(p.class_code)))
  with check (app_private.staff_role() = 'data_entry' and entered_by = auth.uid()
    and exists (select 1 from public.participants p where p.student_code = covariates.student_code and app_private.can_access_class(p.class_code)));

-- The service role (edge functions) bypasses RLS by design in Supabase.
-- Keep the anon role out of the RPCs too.
revoke execute on all functions in schema public from anon;
revoke execute on all functions in schema app_private from anon, public;
grant execute on all functions in schema app_private to authenticated, service_role;
alter default privileges in schema public revoke execute on functions from anon;
