-- Enable helpful extension for UUID generation.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.chats (
  id uuid primary key default gen_random_uuid(),
  user_one uuid not null references public.profiles(id) on delete cascade,
  user_two uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint chats_user_pair_unique unique (user_one, user_two),
  constraint chats_users_are_different check (user_one <> user_two),
  constraint chats_ordered_pair check (user_one < user_two)
);

create table if not exists public.messages (
  id bigint generated always as identity primary key,
  chat_id uuid not null references public.chats(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  content text not null check (char_length(trim(content)) > 0 and char_length(content) <= 2000),
  created_at timestamptz not null default now()
);

create index if not exists idx_messages_chat_id_created_at
  on public.messages (chat_id, created_at);

-- Auto-create profile rows from auth users.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email)
  values (new.id, lower(new.email))
  on conflict (id) do update
  set email = excluded.email;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

-- Backfill profiles for existing users.
insert into public.profiles (id, email)
select id, lower(email)
from auth.users
where email is not null
on conflict (id) do update
set email = excluded.email;

alter table public.profiles enable row level security;
alter table public.chats enable row level security;
alter table public.messages enable row level security;

drop policy if exists "profiles_select_authenticated" on public.profiles;
create policy "profiles_select_authenticated"
on public.profiles for select
to authenticated
using (true);

drop policy if exists "profiles_insert_own_row" on public.profiles;
create policy "profiles_insert_own_row"
on public.profiles for insert
to authenticated
with check (auth.uid() = id);

drop policy if exists "profiles_update_own_row" on public.profiles;
create policy "profiles_update_own_row"
on public.profiles for update
to authenticated
using (auth.uid() = id)
with check (auth.uid() = id);

drop policy if exists "chats_select_participants" on public.chats;
create policy "chats_select_participants"
on public.chats for select
to authenticated
using (auth.uid() = user_one or auth.uid() = user_two);

drop policy if exists "chats_insert_participants" on public.chats;
create policy "chats_insert_participants"
on public.chats for insert
to authenticated
with check (
  (auth.uid() = user_one or auth.uid() = user_two)
  and user_one < user_two
);

drop policy if exists "messages_select_participants" on public.messages;
create policy "messages_select_participants"
on public.messages for select
to authenticated
using (
  exists (
    select 1
    from public.chats c
    where c.id = chat_id
      and (c.user_one = auth.uid() or c.user_two = auth.uid())
  )
);

drop policy if exists "messages_insert_sender_is_participant" on public.messages;
create policy "messages_insert_sender_is_participant"
on public.messages for insert
to authenticated
with check (
  auth.uid() = sender_id
  and exists (
    select 1
    from public.chats c
    where c.id = chat_id
      and (c.user_one = auth.uid() or c.user_two = auth.uid())
  )
);

-- Ensure Realtime can emit new message events.
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'messages'
  ) then
    alter publication supabase_realtime add table public.messages;
  end if;
end;
$$;
