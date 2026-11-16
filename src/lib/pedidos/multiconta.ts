// Mural multi-conta (entregador): traduz a situação CANÔNICA (coluna da conta
// ativa) para o id real da conta dona do pedido antes de gravar no VHSYS.
// Util puro — sem "use server"/"use client".

import type { PedidoKanban, TraducaoSituacoes } from "@/lib/types/pedidos";

/**
 * Destino real de uma movimentação. Sem mural (pedido sem `conta_id` ou sem
 * tradução) → o próprio id, na conta ativa. Com mural → id da conta do pedido;
 * `situacaoId` null quando a conta não tem a etapa equivalente.
 */
export function destinoReal(
  pedido: Pick<PedidoKanban, "conta_id">,
  situacaoCanonica: number,
  traducao?: TraducaoSituacoes
): { situacaoId: number | null; contaId?: string } {
  if (!traducao || !pedido.conta_id) return { situacaoId: situacaoCanonica };
  return { situacaoId: traducao[pedido.conta_id]?.[situacaoCanonica] ?? null, contaId: pedido.conta_id };
}
