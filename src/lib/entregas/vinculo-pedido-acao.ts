"use server";
// Server Action do modal "Cadastrar Entrega" aberto a partir de Pedidos:
// resolve o vínculo (id_vhsys do pedido + número do orçamento) sem sair da tela.

import { createClient } from "@/lib/supabase/server";
import { getSessaoComProfile } from "@/lib/auth/sessao";
import { podeOperarEntregas } from "@/lib/auth/roles";
import { getContaAtiva } from "@/lib/accounts/contexto";
import { getContaComTokensPorId } from "@/lib/accounts/repo";
import { resolverVinculoPedido } from "@/lib/entregas/vinculo-pedido";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function vinculoEntregaDoPedido(
  pedidoId: string,
  contaId?: string
): Promise<{ ok: true; pedidoIdVhsys?: number; orcamentoNumero?: number; contaId?: string } | { ok: false; erro: string }> {
  const { profile } = await getSessaoComProfile();
  if (!podeOperarEntregas(profile?.role)) return { ok: false, erro: "Permissão negada." };
  if (typeof pedidoId !== "string" || !UUID_RE.test(pedidoId)) return { ok: false, erro: "Pedido inválido." };

  // Conta dona do pedido (mural multi-conta): só vale se existir e estiver ativa.
  let contaPedidoId: string | undefined;
  if (contaId) {
    if (!UUID_RE.test(contaId)) return { ok: false, erro: "Conta inválida." };
    const res = await getContaComTokensPorId(contaId);
    if (!res?.account.ativo) return { ok: false, erro: "Conta do pedido não encontrada." };
    contaPedidoId = res.account.id;
  }

  // Leitura pelo client do usuário (RLS): quem é preso a uma conta não lê outras.
  const supabase = await createClient();
  const vinculo = await resolverVinculoPedido(
    supabase,
    pedidoId,
    contaPedidoId ?? (await getContaAtiva()).id
  );
  return { ok: true, ...vinculo, contaId: contaPedidoId };
}
