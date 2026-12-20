-- Functions get EXECUTE for PUBLIC by default, which includes the anon key.
-- Every function checks the caller's role itself, but as a second layer only
-- signed-in staff and the edge functions may call any function at all.
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
revoke execute on function public.set_backup_code(text, text) from authenticated;
revoke execute on function public.bootstrap_pi(text) from authenticated, service_role;
alter default privileges in schema public revoke execute on functions from public;
alter default privileges in schema public revoke execute on functions from anon;
