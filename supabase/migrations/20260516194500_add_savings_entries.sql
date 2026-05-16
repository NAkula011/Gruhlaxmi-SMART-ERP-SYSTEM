create table if not exists public.savings_entries (
  id uuid primary key default gen_random_uuid(),
  asset_type text not null check (asset_type in ('savings', 'rd', 'fd', 'investment')),
  asset_name text,
  entry_type text not null check (entry_type in ('deposit', 'withdraw')),
  amount numeric(12,2) not null check (amount >= 0),
  note text,
  created_at timestamptz not null default now()
);

create index if not exists idx_savings_entries_created
  on public.savings_entries(created_at desc);

alter table public.savings_entries enable row level security;

create policy "auth all savings entries"
on public.savings_entries
for all
to authenticated
using (true)
with check (true);
