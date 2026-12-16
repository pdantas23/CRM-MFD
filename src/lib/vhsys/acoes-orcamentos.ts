"use server";
// Server Actions de ESCRITA de orçamentos no VHSYS — SERVER-ONLY.
// Tokens NUNCA chegam ao browser. Valida admin ou vendedor antes de agir.
// Fluxo: POST /orcamentos → POST /orcamentos/{id}/produtos → upsert no espelho.

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { vhsysPost, vhsysPut, vhsysDelete, vhsysGet, runComTokensVhsys, type VhsysTokens } from "./client";
import { parcelasParaEnvio } from "./parcelas";
import { humanizarErroVhsys } from "./erros";
import { valorTotalOrcamento, valorTotalDosItens } from "./totais";
import { corrigirTotaisNoVhsys } from "./corrigir-totais";
import { exigirAdminOuVendedor } from "./acoes";
import { cacheInvalidate } from "@/lib/crm/cache";
import { getContaAtiva } from "@/lib/accounts/contexto";
import type {
  PayloadCriarOrcamento,
  PayloadItemOrcamento,
  PayloadParcelaOrcamento,
  ItensDiff,
  RespostaCriarOrcamento,
  VhsysOrcamento,
} from "./types";
import {
  construirModeloOrcamento,
  situacaoEfetivaOrcamento,
  type ModeloOrcamento,
} from "./situacoes-orcamento";
import type { SituacaoBase } from "./situacoes-modelo";
import type { OrcamentoRow } from "@/lib/types/pedidos";

// ── Helpers ────────────────────────────────────────────────────────────────

function dataOuNull(s: string | null | undefined): string | null {
  if (!s || s.startsWith("0000-00-00")) return null;
  return s;
}

/** Conta ativa para escrita (id, tokens VHSYS + modelo de situações de orçamento). */
async function contaAtivaEscrita(): Promise<{
  id: string;
  tokens: VhsysTokens;
  modeloOrc: ModeloOrcamento;
}> {
  const conta = await getContaAtiva();
  const admin = createAdminClient();
  const { data } = await admin
    .from("vhsys_situacoes")
    .select("id_vhsys, nome, tipo_status, ordem")
    .eq("conta_id", conta.id)
    .eq("entidade", "orcamentos")
    .eq("lixeira", false)
    .order("ordem");
  return {
    id: conta.id,
    tokens: { ...conta.tokens, apiBase: conta.apiBase },
    modeloOrc: construirModeloOrcamento((data ?? []) as SituacaoBase[]),
  };
}

async function upsertOrcamento(
  orc: VhsysOrcamento,
  conta: { id: string; modeloOrc: ModeloOrcamento },
  // Total autoritativo (soma dos itens que enviamos). Quando informado, vence o
  // total da VHSYS — que pode vir incompleto — e é refletido também no `dados`.
  valorTotalOverride?: number
): Promise<void> {
  const admin = createAdminClient();
  const efetiva = situacaoEfetivaOrcamento(conta.modeloOrc, orc.situacao || null, orc.status_pedido || null);
  const valorTotal = valorTotalOverride ?? valorTotalOrcamento(orc);
  // Mantém o `dados` coerente com o total gravado (quando há override).
  const dados =
    valorTotalOverride !== undefined
      ? { ...orc, valor_total_nota: valorTotalOverride.toFixed(2) }
      : orc;
  const linha = {
    conta_id: conta.id,
    id_vhsys: orc.id_orcamento,
    numero: orc.id_pedido,
    cliente_id_vhsys: orc.id_cliente || null,
    nome_cliente: orc.nome_cliente,
    vendedor_id_vhsys: orc.vendedor_pedido_id || null,
    vendedor_nome: orc.vendedor_pedido || null,
    valor_total: valorTotal,
    situacao_id: efetiva.situacaoId,
    status_base: orc.status_pedido || null,
    origem_situacao: efetiva.origem,
    pedido_emitido: orc.pedido_emitido === 1,
    data_orcamento: dataOuNull(orc.data_pedido),
    validade: dataOuNull(orc.validade_orcamento),
    referencia: orc.referencia_pedido || null,
    obs: orc.obs_pedido || null,
    lixeira: orc.lixeira === "Sim",
    data_cad_vhsys: dataOuNull(orc.data_cad_pedido),
    data_mod_vhsys: dataOuNull(orc.data_mod_pedido),
    dados,
    sincronizado_em: new Date().toISOString(),
  };
  const { error } = await admin
    .from("vhsys_orcamentos")
    .upsert(linha, { onConflict: "conta_id,id_vhsys" });
  if (error) throw new Error(`upsert orçamento no espelho: ${error.message}`);
}

// ── Validação de campos de entrada ─────────────────────────────────────────

function validarItens(itens: PayloadItemOrcamento[]): void {
  for (const item of itens) {
    if (!Number.isInteger(item.id_produto) || item.id_produto <= 0) {
      throw new Error(`id_produto inválido: ${item.id_produto}`);
    }
    if (!item.desc_produto || item.desc_produto.length > 255) {
      throw new Error("desc_produto inválido (vazio ou >255 chars).");
    }
    if (!Number.isFinite(item.qtde_produto) || item.qtde_produto <= 0) {
      throw new Error(`qtde_produto deve ser > 0. Recebido: ${item.qtde_produto}`);
    }
    if (!Number.isFinite(item.valor_unit_produto) || item.valor_unit_produto <= 0) {
      throw new Error(`valor_unit_produto deve ser > 0. Recebido: ${item.valor_unit_produto}`);
    }
    // Campos opcionais — quando presentes, devem ser não-negativos
    for (const campo of ["ipi_produto", "icms_produto", "valor_custo_produto", "peso_produto", "peso_liq_produto"] as const) {
      const v = item[campo];
      if (v !== undefined && (!Number.isFinite(v) || v < 0)) {
        throw new Error(`${campo} deve ser número não-negativo. Recebido: ${v}`);
      }
    }
  }
}

function validarParcelas(parcelas: PayloadParcelaOrcamento[]): void {
  const dataRe = /^\d{4}-\d{2}-\d{2}$/;
  for (const parcela of parcelas) {
    if (!parcela.data_parcela || !dataRe.test(parcela.data_parcela)) {
      throw new Error(`data_parcela inválida: ${parcela.data_parcela}. Use YYYY-MM-DD.`);
    }
    if (!Number.isFinite(parcela.valor_parcela) || parcela.valor_parcela <= 0) {
      throw new Error(`valor_parcela deve ser > 0. Recebido: ${parcela.valor_parcela}`);
    }
    if (parcela.observacoes_parcela && parcela.observacoes_parcela.length > 255) {
      throw new Error("observacoes_parcela excede 255 caracteres.");
    }
  }
}

function validarPayload(payload: PayloadCriarOrcamento): void {
  if (!payload.nome_cliente || payload.nome_cliente.length > 255) {
    throw new Error("nome_cliente inválido (vazio ou >255 chars).");
  }
  if (payload.obs_pedido && payload.obs_pedido.length > 500) {
    throw new Error("obs_pedido excede 500 caracteres.");
  }
  if (payload.referencia_pedido && payload.referencia_pedido.length > 100) {
    throw new Error("referencia_pedido excede 100 caracteres.");
  }
  // Novos campos — validações de limites
  if (payload.frete_por_pedido !== undefined && ![0, 1, 9].includes(payload.frete_por_pedido)) {
    throw new Error("frete_por_pedido deve ser 0, 1 ou 9.");
  }
  if (
    payload.prazo_orcamento !== undefined &&
    (!Number.isInteger(payload.prazo_orcamento) || payload.prazo_orcamento < 0)
  ) {
    throw new Error("prazo_orcamento deve ser inteiro ≥ 0.");
  }
  if (payload.transportadora_pedido && payload.transportadora_pedido.length > 255) {
    throw new Error("transportadora_pedido excede 255 caracteres.");
  }
  if (payload.obs_interno_pedido && payload.obs_interno_pedido.length > 500) {
    throw new Error("obs_interno_pedido excede 500 caracteres.");
  }
  // Campos monetários/peso — strings decimais ≤12 chars
  for (const campo of [
    "desconto_pedido",
    "frete_pedido",
    "peso_total_nota",
    "peso_total_nota_liq",
    "valor_baseICMS",
    "valor_ICMS",
    "valor_baseST",
    "valor_ST",
    "valor_IPI",
  ] as const) {
    const v = payload[campo];
    if (v !== undefined) {
      if (v.length > 12) throw new Error(`${campo} excede 12 caracteres.`);
      if (!/^\d+(\.\d+)?$/.test(v)) throw new Error(`${campo} não é decimal válido.`);
    }
  }
  if (payload.desconto_pedido_porc !== undefined) {
    if (payload.desconto_pedido_porc.length > 100) throw new Error("desconto_pedido_porc excede 100 caracteres.");
    if (!/^\d+(\.\d+)?$/.test(payload.desconto_pedido_porc)) throw new Error("desconto_pedido_porc não é decimal válido.");
  }
  if (payload.valor_total_nota !== undefined) {
    if (payload.valor_total_nota.length > 13) throw new Error("valor_total_nota excede 13 caracteres.");
    if (!/^\d+(\.\d+)?$/.test(payload.valor_total_nota)) throw new Error("valor_total_nota não é decimal válido.");
  }
  if (payload.valor_total_produtos !== undefined && (!Number.isFinite(payload.valor_total_produtos) || payload.valor_total_produtos < 0)) {
    throw new Error("valor_total_produtos deve ser número não-negativo.");
  }
}

// ── Ação: carregar mais orçamentos (Kanban paginação) ────────────────────────

/** Colunas mínimas para o Kanban (sem dados jsonb). */
const COLS_ORCAMENTO =
  "id, id_vhsys, numero, cliente_id_vhsys, nome_cliente, vendedor_id_vhsys, " +
  "vendedor_nome, valor_total, situacao_id, status_base, origem_situacao, " +
  "pedido_emitido, data_orcamento, validade, referencia, obs, lixeira";

type ProfileLeanOrc = { role: string; vendedor_id: number | null };

async function obterProfileOrc(): Promise<ProfileLeanOrc> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Não autenticado.");
  const { data: profile } = await supabase
    .from("profiles")
    .select("role, vendedor_id")
    .eq("id", user.id)
    .single();
  if (!profile) throw new Error("Perfil não encontrado.");
  return profile as ProfileLeanOrc;
}

/**
 * Carrega mais orçamentos de uma coluna específica do Kanban (paginação).
 * Vendedor vê apenas os próprios orçamentos (filtro vendedor_id_vhsys).
 * Espelha buscarMaisPedidos de acoes-pedidos.ts.
 */
export async function buscarMaisOrcamentos(
  situacaoId: number,
  offset: number
): Promise<{ orcamentos: OrcamentoRow[]; erro?: string }> {
  try {
    // situacaoId pode ser negativo (coluna virtual, ex.: -2 "Em andamento");
    // só 0 é inválido.
    if (!Number.isInteger(situacaoId) || situacaoId === 0) {
      throw new Error("situacaoId inválido.");
    }
    if (!Number.isInteger(offset) || offset < 0) {
      throw new Error("offset inválido.");
    }

    const profile = await obterProfileOrc();

    if (profile.role === "vendedor" && !profile.vendedor_id) {
      return { orcamentos: [] };
    }

    const conta = await getContaAtiva();
    const supabase = await createClient();
    const LIMITE = 50;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let query: any = supabase
      .from("vhsys_orcamentos")
      .select(COLS_ORCAMENTO)
      .eq("conta_id", conta.id)
      .eq("lixeira", false)
      .eq("situacao_id", situacaoId)
      .order("data_orcamento", { ascending: false })
      .range(offset, offset + LIMITE - 1);

    if (profile.role === "vendedor") {
      query = query.eq("vendedor_id_vhsys", profile.vendedor_id);
    }

    const { data, error } = await query;
    if (error) throw new Error(error.message);

    return { orcamentos: (data ?? []) as unknown as OrcamentoRow[] };
  } catch (err) {
    return { orcamentos: [], erro: err instanceof Error ? err.message : String(err) };
  }
}

export interface ResultadoCriarOrcamento {
  ok: boolean;
  idOrcamentoVhsys?: number;
  erro?: string;
}

// ── Ação: criar orçamento ──────────────────────────────────────────────────

/**
 * Cria orçamento no VHSYS e faz upsert imediato no espelho.
 * Vendedor sempre cria em seu próprio nome (vendedor_id da sessão).
 * Admin pode especificar qualquer vendedor via payload.
 * Se `parcelas` for fornecido, registra as parcelas após criar os itens
 * (o VHSYS substitui as parcelas anteriores a cada POST).
 */
export async function criarOrcamento(
  payload: PayloadCriarOrcamento,
  itens: PayloadItemOrcamento[],
  parcelas?: PayloadParcelaOrcamento[]
): Promise<ResultadoCriarOrcamento> {
  try {
    const ctx = await exigirAdminOuVendedor();
    const conta = await contaAtivaEscrita();

    validarPayload(payload);
    validarItens(itens);
    if (parcelas && parcelas.length > 0) validarParcelas(parcelas);

    // Vendedor sempre usa seu próprio id — ignora o que vier do form
    const payloadFinal: PayloadCriarOrcamento = { ...payload };
    if (ctx.role === "vendedor") {
      if (!ctx.vendedorId) throw new Error("Perfil de vendedor sem vendedor_id configurado.");
      payloadFinal.vendedor_pedido_id = ctx.vendedorId;
      // nome do vendedor não validamos aqui; o VHSYS resolve pelo id
    }

    const { idVhsys, lista } = await runComTokensVhsys(conta.tokens, async () => {
      const novoOrc = await vhsysPost<RespostaCriarOrcamento>("/orcamentos", payloadFinal);
      const idVhsys = novoOrc.id_orcamento;
      if (!idVhsys) throw new Error("VHSYS não retornou id_orcamento.");

      // Adiciona itens sequencialmente (API não suporta batch real)
      for (const item of itens) {
        await vhsysPost(`/orcamentos/${idVhsys}/produtos`, item);
      }

      // Registra parcelas (substitui anteriores — POST único com array)
      if (parcelas && parcelas.length > 0) {
        await vhsysPost(`/orcamentos/${idVhsys}/parcelas`, parcelasParaEnvio(parcelas));
      }

      let { data: lista } = await vhsysGet<VhsysOrcamento>(`/orcamentos/${idVhsys}`);
      const totalEsperado = valorTotalDosItens(itens, {
        frete: payloadFinal.frete_pedido,
        descontoAbs: payloadFinal.desconto_pedido,
        descontoPorc: payloadFinal.desconto_pedido_porc,
      });
      // Bug do VHSYS (#310/#530): o total do orçamento ignora todo item cujo
      // total (qtde × unitário) tem mais de 2 casas (ex.: 54,6 × 92,29). Corrige
      // gravando os totais no cabeçalho do próprio VHSYS (PDF e sync ficam certos).
      await corrigirTotaisNoVhsys(idVhsys, totalEsperado);
      ({ data: lista } = await vhsysGet<VhsysOrcamento>(`/orcamentos/${idVhsys}`));
      return { idVhsys, lista };
    });

    if (lista[0]) {
      // Total AUTORITATIVO a partir dos itens enviados — o GET pós-criação pode
      // devolver o valor_total_nota incompleto (bug do #310).
      const total = valorTotalDosItens(itens, {
        frete: payloadFinal.frete_pedido,
        descontoAbs: payloadFinal.desconto_pedido,
        descontoPorc: payloadFinal.desconto_pedido_porc,
      });
      await upsertOrcamento(lista[0], conta, total);
    }

    // Invalida o cache da tela de orçamentos para o novo registro aparecer
    // sem esperar o TTL (mesmo padrão das ações de mover situação/emitir).
    cacheInvalidate("orcamentos");
    revalidatePath("/orcamentos");

    return { ok: true, idOrcamentoVhsys: idVhsys };
  } catch (err) {
    return { ok: false, erro: humanizarErroVhsys(err) };
  }
}

// ── Ação: editar orçamento ─────────────────────────────────────────────────

export interface ResultadoAcao {
  ok: boolean;
  erro?: string;
}

/**
 * Edita orçamento via PUT e aplica diff de itens (deleta antigos, insere novos).
 * Exige admin ou autor (vendedor_id da sessão == vendedor do orçamento).
 * Se `parcelas` for fornecido, registra as parcelas (o VHSYS substitui as anteriores).
 */
export async function editarOrcamento(
  idVhsys: number,
  payload: Partial<PayloadCriarOrcamento>,
  itensDiff: ItensDiff,
  parcelas?: PayloadParcelaOrcamento[],
  // Total calculado no CRM (o do preview). Usado no espelho porque o GET
  // pós-PUT volta com o total ainda não recalculado (VHSYS lazy).
  valorTotalEspelho?: number
): Promise<ResultadoAcao> {
  try {
    const ctx = await exigirAdminOuVendedor();
    const conta = await contaAtivaEscrita();

    if (!Number.isInteger(idVhsys) || idVhsys <= 0) {
      throw new Error("idVhsys inválido.");
    }

    if (payload.obs_pedido && payload.obs_pedido.length > 500) {
      throw new Error("obs_pedido excede 500 caracteres.");
    }
    if (payload.referencia_pedido && payload.referencia_pedido.length > 100) {
      throw new Error("referencia_pedido excede 100 caracteres.");
    }
    validarItens(itensDiff.inserir);
    if (itensDiff.atualizar && itensDiff.atualizar.length > 0) {
      validarItens(itensDiff.atualizar.map((a) => a.item));
    }
    if (parcelas && parcelas.length > 0) validarParcelas(parcelas);

    // Verifica autoria
    if (ctx.role === "vendedor") {
      const admin = createAdminClient();
      const { data: orc } = await admin
        .from("vhsys_orcamentos")
        .select("vendedor_id_vhsys")
        .eq("conta_id", conta.id)
        .eq("id_vhsys", idVhsys)
        .single();
      const vendedorOrc = (orc as { vendedor_id_vhsys: number | null } | null)?.vendedor_id_vhsys ?? null;
      if (vendedorOrc !== ctx.vendedorId) {
        throw new Error("Permissão negada: este orçamento não pertence ao seu vendedor.");
      }
      // Vendedor não pode mudar o vendedor do orçamento
      delete payload.vendedor_pedido_id;
      delete payload.vendedor_pedido;
    }

    const lista = await runComTokensVhsys(conta.tokens, async () => {
      // PUT campos principais
      if (Object.keys(payload).length > 0) {
        await vhsysPut(`/orcamentos/${idVhsys}`, payload);
      }

      // Deletar itens removidos
      for (const idPedProduto of itensDiff.deletar) {
        if (!Number.isInteger(idPedProduto) || idPedProduto <= 0) {
          throw new Error(`id_ped_produto inválido: ${idPedProduto}`);
        }
        await vhsysDelete(`/orcamentos/${idVhsys}/produtos/${idPedProduto}`);
      }

      // Atualizar itens alterados in-place (não deleta/reinsere → não infla total)
      for (const { id_ped_produto, item } of itensDiff.atualizar ?? []) {
        if (!Number.isInteger(id_ped_produto) || id_ped_produto <= 0) {
          throw new Error(`id_ped_produto inválido: ${id_ped_produto}`);
        }
        // O VHSYS guarda IPI/ICMS do item como "0.0000" e recusa o PUT sem eles
        // (ou com esse formato): manda sempre os dois com 2 casas.
        await vhsysPut(`/orcamentos/${idVhsys}/produtos/${id_ped_produto}`, {
          ...item,
          ipi_produto: (item.ipi_produto ?? 0).toFixed(2),
          icms_produto: (item.icms_produto ?? 0).toFixed(2),
        });
      }

      // Inserir itens novos
      for (const item of itensDiff.inserir) {
        await vhsysPost(`/orcamentos/${idVhsys}/produtos`, item);
      }

      // Registra parcelas (substitui anteriores — POST único com array)
      if (parcelas && parcelas.length > 0) {
        await vhsysPost(`/orcamentos/${idVhsys}/parcelas`, parcelasParaEnvio(parcelas));
      }

      // Mexer nos itens faz o VHSYS recalcular — e perder de novo itens com total
      // de 3+ casas (#530). Mesmo conserto da criação.
      await corrigirTotaisNoVhsys(idVhsys, valorTotalEspelho);

      const { data } = await vhsysGet<VhsysOrcamento>(`/orcamentos/${idVhsys}`);
      return data;
    });

    if (lista[0]) {
      // O GET pós-PUT pode voltar com o total ainda NÃO recalculado (VHSYS lazy)
      // ou incompleto. Usa o total calculado no CRM (mesmo do preview) como
      // override autoritativo; sem ele, upsertOrcamento reconstrói dos produtos.
      await upsertOrcamento(lista[0], conta, valorTotalEspelho);
    }

    // Invalida o cache da tela de orçamentos para a edição refletir
    // imediatamente (mesmo padrão das demais ações de escrita).
    cacheInvalidate("orcamentos");
    revalidatePath("/orcamentos");

    return { ok: true };
  } catch (err) {
    return { ok: false, erro: humanizarErroVhsys(err) };
  }
}
