-- profiles deliberately has no email column (it's broadly readable for
-- username search), so signing in with a username needs a way to resolve it
-- to an email before calling signInWithPassword. Callable by anon since this
-- happens pre-authentication; only ever returns the email, nothing else.
create or replace function public.get_email_for_username(p_username text)
returns text
language sql
stable
security definer set search_path = public
as $$
  select au.email::text
  from public.profiles p
  join auth.users au on au.id = p.id
  where p.username = p_username;
$$;

grant execute on function public.get_email_for_username(text) to anon, authenticated;
