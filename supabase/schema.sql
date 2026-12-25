-- akuse accounts: run once in Supabase (SQL Editor > New query > Run).
-- Each user only reads and writes their own rows (row level security).

create table if not exists public.anime_list (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  media_id integer not null check (media_id > 0),
  status text not null check (status in ('CURRENT', 'PLANNING', 'COMPLETED', 'DROPPED', 'PAUSED', 'REPEATING')),
  progress integer not null default 0 check (progress between 0 and 100000),
  score integer check (score between 0 and 100),
  updated_at timestamptz not null default now(),
  primary key (user_id, media_id)
);

alter table public.anime_list enable row level security;

drop policy if exists "own list" on public.anime_list;
create policy "own list" on public.anime_list
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

revoke all on public.anime_list from anon, authenticated;
grant select, insert, update, delete on public.anime_list to authenticated;

-- Supabase creates this helper with the project; nobody needs to call it.
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;

-- Cap each list at 5000 anime so one account cannot fill the free database.
create or replace function public.anime_list_limit()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.anime_list
    where user_id = new.user_id and media_id = new.media_id
  ) and (
    select count(*) from public.anime_list where user_id = new.user_id
  ) >= 5000 then
    raise exception 'List limit reached';
  end if;
  return new;
end;
$$;
revoke execute on function public.anime_list_limit() from public, anon, authenticated;

drop trigger if exists anime_list_limit on public.anime_list;
create trigger anime_list_limit
  before insert on public.anime_list
  for each row execute function public.anime_list_limit();

-- Profile pictures: public to view, each user writes only their own folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do nothing;

drop policy if exists "own avatar read" on storage.objects;
create policy "own avatar read" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "own avatar insert" on storage.objects;
create policy "own avatar insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "own avatar update" on storage.objects;
create policy "own avatar update" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "own avatar delete" on storage.objects;
create policy "own avatar delete" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Animes AniList does not have, filled with `npm run catalog`. Their ids start
-- at 1000000000 so they never clash with AniList's in anime_list.media_id.
create table if not exists public.anime (
  id integer primary key check (id >= 1000000000),
  title text not null,
  english text,
  native text,
  search text not null, -- lowercase titles without accents or symbols
  description text,
  cover text check (cover like 'https://%'),
  banner text check (banner like 'https://%'),
  format text check (format in ('TV', 'MOVIE', 'OVA', 'SPECIAL', 'ONA')),
  status text check (status in ('FINISHED', 'RELEASING', 'NOT_YET_RELEASED')),
  start_date date,
  season text check (season in ('WINTER', 'SPRING', 'SUMMER', 'FALL')),
  episodes integer not null default 0 check (episodes >= 0),
  duration integer,
  genres text[] not null default '{}',
  is_adult boolean not null default false,
  id_mal integer,
  anilist_id integer -- set once AniList adds it: it leaves the search, lists keep working
);

-- everyone can read it; nobody can write to it with the app's key
alter table public.anime enable row level security;
drop policy if exists "public catalog" on public.anime;
create policy "public catalog" on public.anime for select to anon, authenticated using (true);
revoke all on public.anime from anon, authenticated;
grant select on public.anime to anon, authenticated;
