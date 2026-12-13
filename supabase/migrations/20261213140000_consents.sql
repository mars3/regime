-- Журнал согласий на обработку персональных данных (Закон РК «О персональных данных и их защите», ст. 8 п. 1:
-- согласие даётся «иным способом, позволяющим подтвердить получение согласия»).
-- Только добавление: строки не меняются и не удаляются пользователем, отзыв — новая строка с action = 'revoke'.
create table public.consents (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  doc text not null check (doc in ('personal_data')),
  version text not null check (version ~ '^\d{4}-\d{2}-\d{2}$'),
  action text not null check (action in ('accept', 'revoke')),
  ua text check (ua is null or length(ua) <= 300),
  created_at timestamptz not null default now()
);
create index consents_user_idx on public.consents (user_id, doc, id desc);
alter table public.consents enable row level security;
create policy "consents: read own" on public.consents for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "consents: add own" on public.consents for insert to authenticated
  with check ((select auth.uid()) = user_id);
revoke all on table public.consents from anon, authenticated;
grant select, insert on table public.consents to authenticated;
