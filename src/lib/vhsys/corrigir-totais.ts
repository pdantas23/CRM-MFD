// Conserto do total de orçamento no VHSYS — SERVER-ONLY. Fora de
// acoes-orcamentos.ts ("use server") de propósito: lá, uma função exportada
// viraria Server Action chamável pelo navegador.
//
// Bug do VHSYS (#310/#530), reproduzido em 09/12/2026: o total do orçamento
// IGNORA todo item cujo total (qtde × unitário) tem mais de 2 casas decimais
// (ex.: 54,6 × 92,29 = 5.039,034). Recalcular (alterar/excluir item, PUT no
// cabeçalho) não resolve; gravar os totais no cabeçalho como TEXTO resolve.

import { vhsysGet, vhsysPut } from "./client";
import type { VhsysOrcamento } from "./types";

/**
 * Conserta no VHSYS o total do orçamento quando ele não bate com a soma dos itens
 * gravados (o VHSYS descarta itens cujo qtde × unitário tem mais de 2 casas).
 * Grava valor_total_produtos/valor_total_nota no cabeçalho — como TEXTO "0.00":
 * em número o PUT recusa ("formato inválido"). Best-effort: só registra no log se
 * falhar (o orçamento já existe; derrubar a ação levaria a duplicar).
 * Deve rodar dentro de runComTokensVhsys.
 */
export async function corrigirTotaisNoVhsys(idVhsys: number, totalNotaEsperado?: number): Promise<void> {
  try {
    const { data: gravados } = await vhsysGet<Record<string, unknown>>(`/orcamentos/${idVhsys}/produtos`);
    const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
    const subtotal = Number(
      gravados
        .reduce((s, i) => s + Math.round(n(i.qtde_produto) * n(i.valor_unit_produto) * 100) / 100 - n(i.valor_desconto), 0)
        .toFixed(2)
    );
    const { data: cab } = await vhsysGet<VhsysOrcamento>(`/orcamentos/${idVhsys}`);
    const atual = cab[0];
    if (!atual || Math.abs(n(atual.valor_total_produtos) - subtotal) <= 0.01) return;
    // Sem total esperado (edição sem preview): produtos − desconto do pedido + frete.
    const nota =
      totalNotaEsperado ??
      Number((subtotal * (1 - n(atual.desconto_pedido_porc) / 100) - n(atual.desconto_pedido) + n(atual.frete_pedido)).toFixed(2));
    await vhsysPut(`/orcamentos/${idVhsys}`, {
      valor_total_produtos: subtotal.toFixed(2),
      valor_total_nota: nota.toFixed(2),
    });
    const { data: depois } = await vhsysGet<VhsysOrcamento>(`/orcamentos/${idVhsys}`);
    const ok = Math.abs(n(depois[0]?.valor_total_produtos) - subtotal) <= 0.01;
    console.warn(
      `[orcamentos] total do VHSYS corrigido no orçamento ${idVhsys}: produtos ${atual.valor_total_produtos} → ${depois[0]?.valor_total_produtos} ` +
        `(soma dos itens ${subtotal}), nota → ${depois[0]?.valor_total_nota}${ok ? "" : " — AINDA DIVERGENTE"}`
    );
  } catch (e) {
    console.warn(`[orcamentos] falha ao corrigir o total do orçamento ${idVhsys}:`, e instanceof Error ? e.message : e);
  }
}

