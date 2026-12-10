-- Профили: ник уникален (без учёта регистра)
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nick text not null check (nick ~ '^[a-z0-9_.-]{3,24}$'),
  created_at timestamptz not null default now()
);
create unique index profiles_nick_key on public.profiles (nick);
alter table public.profiles enable row level security;
create policy "profiles: read own" on public.profiles for select to authenticated
  using ((select auth.uid()) = id);

-- Состояние приложения пользователя (доски, карточки, файлы) одним JSON-документом
create table public.user_state (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  state jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.user_state enable row level security;
create policy "state: read own" on public.user_state for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "state: insert own" on public.user_state for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "state: update own" on public.user_state for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "state: delete own" on public.user_state for delete to authenticated
  using ((select auth.uid()) = user_id);

create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;
create trigger user_state_touch before update on public.user_state
  for each row execute function public.touch_updated_at();

grant select on public.profiles to authenticated;
grant select, insert, update, delete on public.user_state to authenticated;
revoke all on public.profiles, public.user_state from anon;

-- Регистрация по нику и паролю.
-- Supabase Auth работает с email, поэтому ник превращается в служебный адрес <ник>@users.regime.app
-- (почта туда не отправляется). Пользователь создаётся сразу подтверждённым, пароль хэшируется bcrypt.
create or replace function public.register(p_nick text, p_password text)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nick text := lower(trim(p_nick));
  v_email text;
  v_id uuid := gen_random_uuid();
begin
  if v_nick !~ '^[a-z0-9_.-]{3,24}$' then
    raise exception 'bad_nick' using errcode = 'P0001';
  end if;
  if p_password is null or length(p_password) < 8 or length(p_password) > 72 then
    raise exception 'bad_password' using errcode = 'P0001';
  end if;
  -- простая защита от массовых регистраций
  if (select count(*) from public.profiles where created_at > now() - interval '1 minute') >= 20 then
    raise exception 'too_many' using errcode = 'P0001';
  end if;
  v_email := v_nick || '@users.regime.app';
  if exists (select 1 from public.profiles where nick = v_nick)
     or exists (select 1 from auth.users where email = v_email) then
    raise exception 'nick_taken' using errcode = 'P0001';
  end if;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
    extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, jsonb_build_object('nick', v_nick), now(), now(),
    '', '', '', '');

  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_id, v_id::text,
    jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true),
    'email', now(), now(), now());

  insert into public.profiles (id, nick) values (v_id, v_nick);
  return json_build_object('nick', v_nick);
end $$;

revoke all on function public.register(text, text) from public;
grant execute on function public.register(text, text) to anon, authenticated;
revoke all on function public.touch_updated_at() from public, anon, authenticated;
