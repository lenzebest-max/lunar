create table public.profiles (
id uuid primary key references auth.users(id) on delete cascade,
prefs jsonb not null check (octet_length(prefs::text) < 6500000)
);
alter table public.profiles enable row level security;
revoke all on public.profiles from anon, authenticated;
grant select,insert,update,delete on public.profiles to authenticated;
create policy own_profile on public.profiles for all to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
create function public.delete_self() returns void language sql security definer set search_path = '' as $$
delete from auth.users where id = auth.uid();
$$;
revoke all on function public.delete_self() from public,anon;
grant execute on function public.delete_self() to authenticated;