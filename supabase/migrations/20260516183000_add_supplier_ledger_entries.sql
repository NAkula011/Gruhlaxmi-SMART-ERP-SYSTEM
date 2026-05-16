create table if not exists public.supplier_ledger_entries (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.suppliers(id) on delete cascade,
  entry_type text not null check (entry_type in ('credit', 'payment')),
  amount numeric(12,2) not null check (amount >= 0),
  note text,
  created_at timestamptz not null default now()
);

create index if not exists idx_supplier_ledger_supplier_created
  on public.supplier_ledger_entries(supplier_id, created_at desc);

alter table public.supplier_ledger_entries enable row level security;

create policy "auth all supplier ledger"
on public.supplier_ledger_entries
for all
to authenticated
using (true)
with check (true);
