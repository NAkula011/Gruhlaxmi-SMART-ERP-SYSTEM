create table if not exists public.cash_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  opening_cash numeric(12,2) not null default 0,
  note text,
  updated_at timestamptz not null default now()
);

alter table public.cash_settings enable row level security;

create policy "read own cash settings"
on public.cash_settings
for select
to authenticated
using (auth.uid() = user_id);

create policy "write own cash settings"
on public.cash_settings
for all
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);
