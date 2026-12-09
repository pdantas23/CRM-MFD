-- ============================================================
-- ITENS DE ENTREGA (2026-12-09)
--
-- Entrega PARCIAL informa quais produtos do pedido saem nela e em que
-- quantidade (ex.: pedido com 50 placas, saem 25). A soma por item entre as
-- entregas do mesmo orçamento dá o "já entregue" e o restante.
--
-- Aditiva e idempotente. Aplicada pelo Philip no SQL Editor em 2026-12-09.
-- ============================================================

create table if not exists public.entrega_itens (
  id             uuid primary key default gen_random_uuid(),
  entrega_id     uuid not null references public.entregas (id) on delete cascade,
  id_ped_produto bigint not null,          -- item do pedido/orçamento no VHSYS
  id_produto     bigint,                   -- produto no VHSYS
  descricao      text not null,
  qtde           numeric(14,4) not null check (qtde > 0),
  created_at     timestamptz not null default now(),
  unique (entrega_id, id_ped_produto)
);
create index if not exists entrega_itens_entrega_idx on public.entrega_itens (entrega_id);

alter table public.entrega_itens enable row level security;

drop policy if exists "Autenticados leem itens de entrega" on public.entrega_itens;
create policy "Autenticados leem itens de entrega" on public.entrega_itens
  for select using (auth.role() = 'authenticated');

drop policy if exists "Quem opera entregas grava itens" on public.entrega_itens;
create policy "Quem opera entregas grava itens" on public.entrega_itens
  for all
  using (public.role_do_usuario(auth.uid()) in ('admin', 'superadmin', 'entregador'))
  with check (public.role_do_usuario(auth.uid()) in ('admin', 'superadmin', 'entregador'));
