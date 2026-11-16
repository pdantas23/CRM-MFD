import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSessaoComProfile } from "@/lib/auth/sessao";
import { PedidosView } from "@/components/pedidos/PedidosView";
import { parseFiltros, type FiltrosCrm, type SearchParamsLike } from "@/lib/crm/filtros";
import { somarMetricasPedidos, type Escopo, type Metrica } from "@/lib/crm/metricas";
import { pedidosOnda0, pedidosOnda1, pedidosOnda2, carregarModeloSituacoes } from "@/lib/crm/carregar";
import { comCache } from "@/lib/crm/cache";
import { ehAdmin, ehSuperadmin, podeOperarEntregas } from "@/lib/auth/roles";
import { getContaAtiva } from "@/lib/accounts/contexto";
import { listarContasAtivas } from "@/lib/accounts/repo";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ModeloSituacoes } from "@/lib/vhsys/situacoes-modelo";
import type { ContaInfoMap } from "@/components/entregas/ContaBadge";
import type {
  PedidoKanban,
  SituacaoRow,
  TraducaoSituacoes,
} from "@/lib/types/pedidos";

export const dynamic = "force-dynamic";

type Supa = Awaited<ReturnType<typeof createClient>>;

interface DadosConta {
  modelo: ModeloSituacoes;
  situacoes: SituacaoRow[];
  pedidos: PedidoKanban[];
  metricas: Metrica[];
  vendedores: { id_vhsys: number; nome: string }[];
  atingiuLimitePorSituacao: Record<number, boolean>;
}

/**
 * Entregador: só as colunas da liberação de entrega em diante (sem
 * aguardando/pagamento parcial). Recortar `colunas` limita o kanban, as
 * consultas e as métricas (carregar.ts / metricas.ts usam modelo.colunas).
 */
function recortarModelo(modeloConta: ModeloSituacoes, role: string | undefined): {
  modelo: ModeloSituacoes;
  faixa: Set<number> | null;
} {
  if (role !== "entregador") return { modelo: modeloConta, faixa: null };
  const faixa = new Set<number>([
    ...modeloConta.gateEntrega,
    ...(modeloConta.entregueId !== null ? [modeloConta.entregueId] : []),
  ]);
  return { modelo: { ...modeloConta, colunas: modeloConta.colunas.filter((id) => faixa.has(id)) }, faixa };
}

/** Carrega o kanban/lista/métricas de UMA conta (o que a página sempre fez). */
async function carregarConta(
  supabase: Supa,
  filtros: FiltrosCrm,
  role: string | undefined,
  vendedorId: number | null,
  conta: { id: string; slug: string },
  modeloConta: ModeloSituacoes
): Promise<DadosConta> {
  const { modelo, faixa } = recortarModelo(modeloConta, role);
  const escopo: Escopo = { role: role ?? "", vendedorId, contaId: conta.id, modelo };

  // ── Onda 0 (apenas quando "Contas sem dar baixa" ligado) ──────────────────
  // O recorte precisa dos números do subconjunto ANTES do kanban (para o .in()
  // das colunas). Barato: restringe à situação 857 (indexada) e consulta só a
  // view financeira. Com o toggle desligado, a RPC cobre as métricas.
  const onda0 = filtros.soComSaldo ? await pedidosOnda0(supabase, filtros, escopo) : null;
  const numerosSaldo = onda0?.numerosSaldo ?? null;
  const dadosPedidos = onda0?.dadosPedidos ?? null;

  // Chave de cache inclui rota, filtros, página-kanban e escopo do usuário
  // (obrigatório para não vazar dados entre usuários em instâncias quentes).
  const chavePedidos = `pedidos|${conta.slug}|${escopo.role}|${escopo.vendedorId ?? ""}|${JSON.stringify(filtros)}`;

  // ── Ondas 1+2 juntas no mesmo comCache ────────────────────────────────────
  // Cache hit pula AMBAS as ondas (kanban + financeiro/clientes/entregas).
  const { onda1, onda2 } = await comCache(chavePedidos, 30_000, async () => {
    const onda1 = await pedidosOnda1(supabase, filtros, escopo, dadosPedidos, numerosSaldo);
    const onda2 = await pedidosOnda2(supabase, onda1.pedidos, escopo.contaId);
    return { onda1, onda2 };
  });

  const pedidos = onda1.pedidos;
  const { financeiro, clientes, entregasVinculadas, cobrancaNaEntregaIds, parcelasPorPedido } = onda2;

  const financeiroPorPedido = new Map(financeiro.map((f) => [f.pedido_id, f]));
  const clientePorId = new Map(clientes.map((c) => [c.id_vhsys, c]));
  const comEntrega = new Set(entregasVinculadas.map((e) => e.pedido_id).filter(Boolean));

  // Comprovantes de entrega (fora do cache: muda ao anexar). Só dos pedidos
  // entregues; tabela sem policies → service role. Sem a migration 0041 a
  // consulta falha e o card só não mostra o indicador.
  const entreguesIds = pedidos.filter((p) => p.situacao_id === modelo.entregueId).map((p) => p.id);
  const comComprovante = new Set<string>();
  if (entreguesIds.length) {
    const { data } = await createAdminClient()
      .from("pedido_comprovantes")
      .select("pedido_id")
      .in("pedido_id", entreguesIds);
    for (const c of (data ?? []) as { pedido_id: string | null }[]) if (c.pedido_id) comComprovante.add(c.pedido_id);
  }

  const kanban: PedidoKanban[] = pedidos.map((p) => ({
    ...p,
    financeiro: financeiroPorPedido.get(p.id) ?? null,
    cliente: p.cliente_id_vhsys ? clientePorId.get(p.cliente_id_vhsys) ?? null : null,
    entregaRegistrada: comEntrega.has(p.id),
    comprovanteEntrega: comComprovante.has(p.id),
    cobrancaNaEntrega: p.id_vhsys != null && cobrancaNaEntregaIds.has(p.id_vhsys),
    parcelas: p.id_vhsys != null ? parcelasPorPedido.get(p.id_vhsys) ?? [] : [],
  }));

  return {
    modelo,
    situacoes: ((onda1.situacoes ?? []) as SituacaoRow[]).filter((s) => !faixa || faixa.has(s.id_vhsys)),
    pedidos: kanban,
    metricas: onda1.metricas,
    vendedores: (onda1.vendedores ?? []) as { id_vhsys: number; nome: string }[],
    atingiuLimitePorSituacao: onda1.atingiuLimitePorSituacao,
  };
}

/** Nome de situação normalizado (sem acento/caixa) para casar etapas entre contas. */
function normalizar(nome: string): string {
  return nome.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/**
 * Mural multi-conta do ENTREGADOR: pedidos de todas as contas ativas juntos.
 * As situações têm IDs próprios por conta, então as colunas são as da conta
 * ATIVA (canônicas) e cada outra conta é casada por NOME da etapa (fallback:
 * mesma posição na faixa). Os pedidos levam `conta_id` e o id canônico; as
 * escritas traduzem de volta pelo `traducao` (canônico → real da conta).
 */
async function carregarTodasContas(
  supabase: Supa,
  filtros: FiltrosCrm,
  role: string | undefined,
  vendedorId: number | null
): Promise<DadosConta & { traducao: TraducaoSituacoes; contas: ContaInfoMap }> {
  const [ativa, todas] = await Promise.all([getContaAtiva(), listarContasAtivas()]);
  const contas = [
    { id: ativa.id, slug: ativa.slug },
    ...todas.filter((c) => c.id !== ativa.id).map((c) => ({ id: c.id, slug: c.slug })),
  ];

  const modelosConta = await Promise.all(contas.map((c) => carregarModeloSituacoes(supabase, c.id)));
  const canonico = recortarModelo(modelosConta[0], role).modelo;
  const canonPorNome = new Map(canonico.colunas.map((id) => [normalizar(canonico.nomePorId[id] ?? ""), id]));

  // real → canônico e canônico → real, por conta.
  const paraCanon: Record<string, Map<number, number>> = {};
  const traducao: TraducaoSituacoes = {};
  contas.forEach((c, i) => {
    const m = recortarModelo(modelosConta[i], role).modelo;
    const mapa = new Map<number, number>();
    m.colunas.forEach((idReal, pos) => {
      const canon = canonPorNome.get(normalizar(m.nomePorId[idReal] ?? "")) ?? canonico.colunas[pos];
      if (canon !== undefined) mapa.set(idReal, canon);
    });
    paraCanon[c.id] = mapa;
    traducao[c.id] = Object.fromEntries(Array.from(mapa, ([real, canon]) => [canon, real]));
  });

  // Filtro de situação chega em ids canônicos: traduz para cada conta.
  const dados = await Promise.all(
    contas.map((c, i) => {
      const filtrosConta =
        filtros.situacoes.length > 0
          ? {
              ...filtros,
              situacoes: (() => {
                const reais = filtros.situacoes
                  .map((canon) => traducao[c.id][canon])
                  .filter((id): id is number => id !== undefined);
                return reais.length > 0 ? reais : [0]; // nenhuma etapa equivalente → nada
              })(),
            }
          : filtros;
      return carregarConta(supabase, filtrosConta, role, vendedorId, c, modelosConta[i]);
    })
  );

  const pedidos: PedidoKanban[] = [];
  const atingiu: Record<number, boolean> = {};
  dados.forEach((d, i) => {
    const contaId = contas[i].id;
    const mapa = paraCanon[contaId];
    for (const p of d.pedidos) {
      const canon = p.situacao_id !== null ? mapa.get(p.situacao_id) : undefined;
      if (canon === undefined) continue; // etapa sem equivalente na conta ativa
      pedidos.push({ ...p, situacao_id: canon, conta_id: contaId });
    }
    for (const [real, v] of Object.entries(d.atingiuLimitePorSituacao)) {
      const canon = mapa.get(Number(real));
      if (canon !== undefined && v) atingiu[canon] = true;
    }
  });
  // Mais recentes primeiro, misturando as contas.
  pedidos.sort((a, b) => (b.data_pedido ?? "").localeCompare(a.data_pedido ?? ""));

  return {
    modelo: canonico,
    situacoes: dados[0].situacoes,
    pedidos,
    metricas: somarMetricasPedidos(dados.map((d) => d.metricas)),
    vendedores: [], // ids de vendedor são por conta: sem filtro no mural
    atingiuLimitePorSituacao: atingiu,
    traducao,
    // Selos KCM/SA (como em Entregas).
    contas: Object.fromEntries(
      todas.map((c) => [c.id, { slug: c.slug, nome: c.nomeEmpresa, cor: c.themeColor }])
    ),
  };
}

export default async function PedidosPage({
  searchParams,
}: {
  searchParams?: SearchParamsLike;
}) {
  const supabase = await createClient();

  const { profile } = await getSessaoComProfile();

  // Pedidos: admin, vendedor, financeiro e entregador (este só a partir de
  // "pagamento aprovado").
  if (
    profile &&
    !ehAdmin(profile.role) &&
    profile.role !== "vendedor" &&
    profile.role !== "financeiro" &&
    profile.role !== "entregador"
  ) {
    redirect("/entregas");
  }

  const role = profile?.role;
  const ehEntregador = role === "entregador";
  const podeEscrever = ehAdmin(role) || role === "vendedor" || role === "financeiro" || role === "entregador";
  // Aprovar pagamento (parcial/aprovado) e mover pedidos em "aguardando pagamento"
  // são exclusivos de superadmin e financeiro. Admin e vendedor ficam restritos.
  const restricaoPagamento = !(ehSuperadmin(role) || role === "financeiro");
  // Cadastro de entrega: admin/superadmin e entregador.
  const podeCadastrarEntrega = podeOperarEntregas(role);
  const vendedorId = profile?.vendedor_id ?? null;
  // Entregador não vê valores: o filtro de saldo ("Contas sem dar baixa") não
  // vale para ele, mesmo que venha na URL.
  const filtrosUrl = parseFiltros(searchParams, "pedidos");
  const filtros = ehEntregador ? { ...filtrosUrl, soComSaldo: false } : filtrosUrl;

  // Entregador: mural com os pedidos de TODAS as contas (KCM + SA), como em
  // Entregas. Demais papéis: só a conta ativa, como sempre.
  let dados: DadosConta & { traducao?: TraducaoSituacoes; contas?: ContaInfoMap };
  if (ehEntregador) {
    dados = await carregarTodasContas(supabase, filtros, role, vendedorId);
  } else {
    const conta = await getContaAtiva();
    const modeloConta = await carregarModeloSituacoes(supabase, conta.id);
    dados = await carregarConta(supabase, filtros, role, vendedorId, conta, modeloConta);
  }

  // Entregador: só a situação do pedido. Os valores (total, recebido, saldo,
  // parcelas) nem chegam ao navegador; das métricas fica só a quantidade.
  if (ehEntregador) {
    dados = {
      ...dados,
      pedidos: dados.pedidos.map((p) => ({
        ...p,
        valor_total: null,
        financeiro: null,
        parcelas: [],
        cobrancaNaEntrega: false,
      })),
      metricas: dados.metricas
        .filter((m) => m.label === "Pedidos")
        .map(({ label, valor }) => ({ label, valor })),
    };
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-gray-900">Pedidos</h1>
      </div>

      <PedidosView
        situacoes={dados.situacoes}
        pedidos={dados.pedidos}
        podeEscrever={podeEscrever}
        atingiuLimitePorSituacao={dados.atingiuLimitePorSituacao}
        vendedores={dados.vendedores}
        mostrarFiltroVendedor={role !== "vendedor" && !ehEntregador}
        filtros={filtros}
        metricas={dados.metricas}
        modelo={dados.modelo}
        restricaoPagamento={restricaoPagamento}
        podeCadastrarEntrega={podeCadastrarEntrega}
        traducaoSituacoes={dados.traducao}
        contas={dados.contas}
        layoutEntregador={ehEntregador}
        ocultarValores={ehEntregador}
      />
    </div>
  );
}
