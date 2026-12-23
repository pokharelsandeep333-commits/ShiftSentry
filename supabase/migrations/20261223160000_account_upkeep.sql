-- Two small repairs around an account's own row.
--
-- Nothing here changes a row that is already saved.


-- 1. The profile's email follows the sign-in email.
--
-- Password resets and the confirmation before an admin deletes an account go by
-- profiles.email, which was only ever written once, at sign-up. When this was
-- written every profile still had its sign-in email, so nothing needs catching
-- up.
create function public.follow_sign_in_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.email is not null then
    update public.profiles set email = new.email where id = new.id and email is distinct from new.email;
  end if;
  return null;
end;
$$;
revoke execute on function public.follow_sign_in_email() from public, anon, authenticated;

create trigger on_auth_user_email_changed after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function public.follow_sign_in_email();


-- 2. A signed-in user whose profile row is missing gets it back.
--
-- The app tried to insert the row as the user, which no rule allows, so such an
-- account could not open a single page. This makes the same row as sign-up does
-- (handle_new_user), for the caller only, and only while the account exists: a
-- deleted account's token still reads as valid until it expires.
create function public.restore_own_profile() returns void
language sql security definer set search_path = '' as $$
  insert into public.profiles (id, email, display_name)
  select id, email, left(nullif(raw_user_meta_data ->> 'full_name', ''), 100)
    from auth.users where id = (select auth.uid()) and email is not null
  on conflict (id) do nothing;
$$;
revoke execute on function public.restore_own_profile() from public, anon;
grant execute on function public.restore_own_profile() to authenticated;
comment on function public.restore_own_profile() is
  'Makes the caller''s missing profile row again, as sign-up does. Does nothing when the row or the account is not there to match.';
