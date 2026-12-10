-- Профиль: отображаемое имя и должность. Ник — логин, его не меняем.
alter table public.profiles
  add column if not exists name text check (name is null or char_length(name) between 1 and 60),
  add column if not exists title text check (title is null or char_length(title) <= 80),
  add column if not exists updated_at timestamptz not null default now();

drop policy if exists "profiles: update own" on public.profiles;
create policy "profiles: update own" on public.profiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

-- клиент может менять только имя и должность своей строки
grant update (name, title) on public.profiles to authenticated;

create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();
