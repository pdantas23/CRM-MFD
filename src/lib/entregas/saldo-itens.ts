// Saldo por item de um pedido para ENTREGA PARCIAL — SERVER-ONLY, sem checagem de
// sessão (quem chama autoriza). Itens vêm do VHSYS (o espelho não guarda os
// produtos do orçamento); entrega_itens das entregas do mesmo orçamento somam como
// "entregue" (confirmadas) ou "agendado" (ainda não confirmadas).

import { getContaComTokensPorId } from "@/lib/accounts/repo";
import { runComTokensVhsys, vhsysGet } from "@/lib/vhsys/client";
import type { createClient } from "@/lib/supabase/server";

type Supa = Awaited<ReturnType<typeof createClient>>;

export interface SaldoItem {
  id_ped_produto: number;
  id_produto: number | null;
  descricao: string;
  /** Quantidade do pedido. */
  pedido: number;
  /** Já entregue: entregas deste orçamento confirmadas ("marcar entregue"). */
  entregue: number;
  /** Agendado: entregas deste orçamento cadastradas, ainda não confirmadas. */
  agendado: number;
  /** pedido − entregue − agendado (nunca negativo). */
  restante: number;
}

const num = (v: unknown) => {
  const n = Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};

/**
 * Itens do orçamento (id_vhsys) com o saldo a entregar. `ignorarEntregaId`
 * exclui uma entrega da soma (útil ao editar).
 */
export async function calcularSaldoItens(
  supabase: Supa,
  contaId: string,
  orcamento: { id: string; id_vhsys: number },
  ignorarEntregaId?: string
): Promise<SaldoItem[]> {
  const conta = await getContaComTokensPorId(contaId);
  if (!conta) throw new Error("Conta do pedido não encontrada.");

  const { data: itens } = await runComTokensVhsys(conta.tokens, () =>
    vhsysGet<Record<string, unknown>>(`/orcamentos/${orcamento.id_vhsys}/produtos`)
  );

  let q = supabase
    .from("entrega_itens")
    .select("id_ped_produto, qtde, entrega_id, entregas!inner(orcamento_id, entregue_em)")
    .eq("entregas.orcamento_id", orcamento.id);
  if (ignorarEntregaId) q = q.neq("entrega_id", ignorarEntregaId);
  const { data: saidas, error } = await q;
  if (error) throw new Error(`entrega_itens: ${error.message}`);

  const entreguePor = new Map<number, number>();
  const agendadoPor = new Map<number, number>();
  type Saida = { id_ped_produto: number; qtde: number; entregas: { entregue_em: string | null } | { entregue_em: string | null }[] };
  for (const s of (saidas ?? []) as unknown as Saida[]) {
    const id = Number(s.id_ped_produto);
    const ent = Array.isArray(s.entregas) ? s.entregas[0] : s.entregas;
    const mapa = ent?.entregue_em ? entreguePor : agendadoPor;
    mapa.set(id, (mapa.get(id) ?? 0) + num(s.qtde));
  }

  return (itens ?? []).map((i) => {
    const id = Number(i.id_ped_produto);
    const pedido = num(i.qtde_produto);
    const entregue = entreguePor.get(id) ?? 0;
    const agendado = agendadoPor.get(id) ?? 0;
    return {
      id_ped_produto: id,
      id_produto: Number(i.id_produto) || null,
      descricao: String(i.desc_produto ?? "").trim(),
      pedido,
      entregue,
      agendado,
      restante: Math.max(0, Number((pedido - entregue - agendado).toFixed(4))),
    };
  });
}
