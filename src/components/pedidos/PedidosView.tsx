"use client";

import { useState } from "react";
import { PedidosKanban } from "./PedidosKanban";
import { PedidoModal } from "./PedidoModal";
import { PedidosCalendario } from "./PedidosCalendario";
import { EntityToolbar } from "@/components/crm/EntityToolbar";
import { EntityMetrics } from "@/components/crm/EntityMetrics";
import { FiltrosPedido } from "@/components/crm/FiltrosPedido";
import { FiltrosUrlProvider } from "@/components/crm/FiltrosUrlProvider";
import { OverlayCarregando } from "@/components/crm/OverlayCarregando";
import { ViewToggle } from "@/components/crm/ViewToggle";
import { EntityTable, type ColunaTabela } from "@/components/crm/EntityTable";
import { formatBRL, formatarData } from "@/lib/format";
import type { ModeloSituacoes } from "@/lib/vhsys/situacoes-modelo";
import type { Metrica } from "@/lib/crm/metricas";
import type { FiltrosCrm } from "@/lib/crm/filtros";
import type { PedidoKanban, PedidoRow, SituacaoRow, TraducaoSituacoes } from "@/lib/types/pedidos";
import { ContaBadge, type ContaInfoMap } from "@/components/entregas/ContaBadge";
import { BadgeSituacao } from "./BadgeSituacao";
import { NovaEntregaModal } from "@/components/entregas/NovaEntregaModal";

type ViewAtual = "kanban" | "lista" | "calendario";

interface PedidosViewProps {
  situacoes: SituacaoRow[];
  pedidos: PedidoKanban[];
  /** true = admin ou vendedor — pode ver controles de mover situação */
  podeEscrever?: boolean;
  /** Por situacao_id, indica se atingiu o limite de 50 itens */
  atingiuLimitePorSituacao?: Record<number, boolean>;
  /** Lista de vendedores para o filtro de busca */
  vendedores?: { id_vhsys: number; nome: string }[];
  /** Exibir dropdown de vendedor (false para role=vendedor) */
  mostrarFiltroVendedor?: boolean;
  /** Filtros parseados pelo server (fonte de verdade da toolbar). */
  filtros: FiltrosCrm;
  /** Métricas agregadas do conjunto filtrado. */
  metricas: Metrica[];
  /** Modelo de situações da conta (colunas/segmentos/gate data-driven). */
  modelo: ModeloSituacoes;
  /** true (vendedor): não pode mover para pagamento parcial/aprovado. */
  restricaoPagamento?: boolean;
  /** true (admin/superadmin): pode cadastrar entrega a partir do pedido. */
  podeCadastrarEntrega?: boolean;
  /** Mural multi-conta (entregador): canônico → id real por conta. */
  traducaoSituacoes?: TraducaoSituacoes;
  /** Mural multi-conta: dados das contas para os selos (KCM/SA). */
  contas?: ContaInfoMap;
  /**
   * Layout do entregador: seletor Kanban/Lista no topo, filtros em modal ao
   * lado da busca e lista em cartões (celular) com botão de ações.
   */
  layoutEntregador?: boolean;
  /** Entregador: sem valores (pago/em aberto) — só a situação do pedido. */
  ocultarValores?: boolean;
}

export function PedidosView({
  situacoes,
  pedidos,
  podeEscrever,
  atingiuLimitePorSituacao = {},
  vendedores = [],
  mostrarFiltroVendedor = false,
  filtros,
  metricas,
  modelo,
  restricaoPagamento = false,
  podeCadastrarEntrega = false,
  traducaoSituacoes,
  contas,
  layoutEntregador = false,
  ocultarValores = false,
}: PedidosViewProps) {
  const [selecionado, setSelecionado] = useState<PedidoKanban | null>(null);
  // Cadastro de entrega em modal (sem sair de Pedidos).
  const [novaEntregaDe, setNovaEntregaDe] = useState<PedidoKanban | null>(null);
  function abrirNovaEntrega(p: PedidoKanban) {
    setSelecionado(null);
    setNovaEntregaDe(p);
  }
  const [viewAtual, setViewAtual] = useState<ViewAtual>("kanban");

  // Mês/ano atual para o calendário
  const hoje = new Date();
  const anoAtual = hoje.getFullYear();
  const mesAtual = hoje.getMonth() + 1; // 1-based

  // Pedidos sem financeiro para o calendário (Server Action busca os do mês)
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const pedidosBase: PedidoRow[] = pedidos.map(({ financeiro: _f, cliente: _c, entregaRegistrada: _e, ...p }) => p);

  // Situações reais da entidade para o multi-select da toolbar.
  const opcoesSituacao = situacoes.map((s) => ({ id: s.id_vhsys, nome: s.nome }));

  // Mapa de situação por id para o badge na visão Lista.
  const situacaoPorId = new Map(situacoes.map((s) => [s.id_vhsys, s]));

  // Saldo do pedido (mesma regra na tabela e nos cartões do celular).
  function celulaSaldo(p: PedidoKanban) {
        const fin = p.financeiro;
        const temContas = !!fin && fin.total_contas > 0;
        const saldo = fin?.saldo ?? 0;
        // Valor ainda em aberto: o saldo das contas ou, se nenhuma conta foi
        // lançada, o total do pedido (nada confirmado como recebido no VHSYS).
        const emAberto = temContas ? saldo : (p.valor_total ?? 0);
        // ALERTA (vermelho): pagamento aprovado, mas o VHSYS ainda não confirmou
        // a liquidação — sinaliza ao admin que falta dar baixa no pagamento.
        if (p.situacao_id === modelo.pagamentoAprovadoId && emAberto > 0) {
          return <span className="font-semibold text-red-700">{formatBRL(emAberto)}</span>;
        }
        // Sem contas lançadas e fora do estado aprovado: nada a exibir.
        if (!temContas) return <span className="text-gray-400">—</span>;
        // Saldo a prazo a receber.
        if (saldo > 0) {
          return (
            <span className="font-semibold text-amber-700">{formatBRL(saldo)}</span>
          );
        }
        return <span className="text-green-700 font-medium">Quitado</span>;
  }

  // Colunas da visão Lista.
  const colunasLista: ColunaTabela<PedidoKanban>[] = [
    {
      header: "Nº",
      render: (p) => (
        <span className="font-semibold text-gray-900">#{p.numero}</span>
      ),
      tdClassName: "text-gray-900",
    },
    {
      header: "Cliente",
      render: (p) => (
        <span className="inline-flex items-center gap-1.5 text-gray-900">
          {contas && p.conta_id && <ContaBadge contaId={p.conta_id} contas={contas} />}
          {p.nome_cliente}
        </span>
      ),
    },
    {
      header: "Vendedor",
      render: (p) => <span className="text-gray-500">{p.vendedor_nome ?? "—"}</span>,
    },
    {
      header: "Data",
      render: (p) => (
        <span className="text-gray-500">
          {p.data_pedido ? formatarData(p.data_pedido) : "—"}
        </span>
      ),
    },
    {
      header: "Valor",
      align: "right",
      render: (p) => (
        <span className="font-medium text-gray-900">{formatBRL(p.valor_total ?? 0)}</span>
      ),
    },
    {
      header: "Situação",
      render: (p) => {
        const situacao = p.situacao_id ? situacaoPorId.get(p.situacao_id) : null;
        return <BadgeSituacao nome={situacao?.nome ?? p.status_base ?? "—"} />;
      },
    },
    {
      header: "Saldo",
      align: "right",
      render: (p) => celulaSaldo(p),
    },
  ];

  return (
    <FiltrosUrlProvider>
      {layoutEntregador && (
        <div className="mb-4">
          <ViewToggle
            opcoes={[
              { valor: "kanban", label: "Kanban", icone: ICONE_KANBAN },
              { valor: "lista", label: "Lista", icone: ICONE_LISTA },
            ]}
            valor={viewAtual}
            onChange={(v) => setViewAtual(v as ViewAtual)}
            variante="segmentado"
          />
        </div>
      )}

      <EntityToolbar
        filtros={filtros}
        situacoes={opcoesSituacao}
        vendedores={vendedores}
        mostrarVendedor={mostrarFiltroVendedor}
        filtroEspecifico={<FiltrosPedido ocultarSaldo={ocultarValores} />}
        filtrosEmModal={layoutEntregador}
        acaoPrimaria={
          layoutEntregador ? undefined : (
            <ViewToggle
              opcoes={[
                { valor: "kanban", label: "Kanban" },
                { valor: "lista", label: "Lista" },
                { valor: "calendario", label: "Calendário" },
              ]}
              valor={viewAtual}
              onChange={(v) => setViewAtual(v as ViewAtual)}
            />
          )
        }
      />

      <OverlayCarregando>
        {/* Entregador: sem cards — a quantidade fica no topo da lista. */}
        {!layoutEntregador && <EntityMetrics metricas={metricas} />}

        {viewAtual === "kanban" && (
          <PedidosKanban
            situacoes={situacoes}
            pedidos={pedidos}
            onCardClick={setSelecionado}
            atingiuLimitePorSituacao={atingiuLimitePorSituacao}
            podeEscrever={podeEscrever}
            modelo={modelo}
            restricaoPagamento={restricaoPagamento}
            podeCadastrarEntrega={podeCadastrarEntrega}
            traducaoSituacoes={traducaoSituacoes}
            contas={contas}
            ocultarValores={ocultarValores}
            onCadastrarEntrega={abrirNovaEntrega}
          />
        )}

        {viewAtual === "lista" && layoutEntregador && (
          // Celular: cartões numa vista só (sem rolar para o lado).
          <ListaCartoes
            pedidos={pedidos}
            situacaoPorId={situacaoPorId}
            contas={contas}
            celulaSaldo={celulaSaldo}
            ocultarValores={ocultarValores}
            onAbrir={setSelecionado}
          />
        )}

        {viewAtual === "lista" && (
          <div className={layoutEntregador ? "hidden md:block" : undefined}>
            <EntityTable<PedidoKanban>
              colunas={
                ocultarValores
                  ? colunasLista.filter((c) => c.header !== "Valor" && c.header !== "Saldo")
                  : colunasLista
              }
              rows={pedidos}
              getRowKey={(p) => p.id}
              onRowClick={(p) => setSelecionado(p)}
              emptyMessage="Nenhum pedido encontrado com estes filtros."
              cabecalho={
                layoutEntregador && pedidos.length > 0 ? (
                  <>
                    <span className="text-sm font-semibold text-gray-900">{pedidos.length}</span>{" "}
                    <span className="text-sm text-gray-500">{pedidos.length === 1 ? "pedido" : "pedidos"}</span>
                  </>
                ) : undefined
              }
            />
          </div>
        )}

        {viewAtual === "calendario" && (
          <PedidosCalendario
            pedidosIniciais={pedidosBase}
            anoInicial={anoAtual}
            mesInicial={mesAtual}
            situacoes={situacoes}
            onPedidoClick={setSelecionado}
          />
        )}
      </OverlayCarregando>

      {selecionado && (
        <PedidoModal
          pedido={selecionado}
          situacoes={situacoes}
          onClose={() => setSelecionado(null)}
          podeEscrever={podeEscrever}
          modelo={modelo}
          restricaoPagamento={restricaoPagamento}
          podeCadastrarEntrega={podeCadastrarEntrega}
          traducaoSituacoes={traducaoSituacoes}
          ocultarValores={ocultarValores}
          onCadastrarEntrega={abrirNovaEntrega}
        />
      )}

      {novaEntregaDe && (
        <NovaEntregaModal pedido={novaEntregaDe} onClose={() => setNovaEntregaDe(null)} />
      )}
    </FiltrosUrlProvider>
  );
}

const ICONE_KANBAN = (
  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 17V7m0 10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h2a2 2 0 012 2m0 10a2 2 0 002 2h2a2 2 0 002-2M9 7a2 2 0 012-2h2a2 2 0 012 2m0 10V7m0 10a2 2 0 002 2h2a2 2 0 002-2V7a2 2 0 00-2-2h-2a2 2 0 00-2 2" />
  </svg>
);

const ICONE_LISTA = (
  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
  </svg>
);

/** Lista em cartões (celular, entregador): nome com a largura toda e ações. */
function ListaCartoes({
  pedidos,
  situacaoPorId,
  contas,
  celulaSaldo,
  onAbrir,
  ocultarValores,
}: {
  pedidos: PedidoKanban[];
  situacaoPorId: Map<number, SituacaoRow>;
  contas?: ContaInfoMap;
  celulaSaldo: (p: PedidoKanban) => React.ReactNode;
  onAbrir: (p: PedidoKanban) => void;
  ocultarValores: boolean;
}) {
  if (pedidos.length === 0) {
    return (
      <div className="card px-6 py-12 text-center text-sm text-gray-500 md:hidden">
        Nenhum pedido encontrado com estes filtros.
      </div>
    );
  }
  return (
    <div className="card overflow-hidden md:hidden">
      <div className="border-b border-gray-100 px-4 py-2.5">
        <span className="text-sm font-semibold text-gray-900">{pedidos.length}</span>{" "}
        <span className="text-sm text-gray-500">{pedidos.length === 1 ? "pedido" : "pedidos"}</span>
      </div>
      <ul className="divide-y divide-gray-100">
        {pedidos.map((p) => {
          const situacao = p.situacao_id ? situacaoPorId.get(p.situacao_id) : null;
          return (
            <li key={p.id} onClick={() => onAbrir(p)} className="cursor-pointer px-4 py-3 transition-colors hover:bg-gray-50">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold leading-snug text-gray-900">{p.nome_cliente}</p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-gray-500">
                    {contas && p.conta_id && <ContaBadge contaId={p.conta_id} contas={contas} />}
                    <span>#{p.numero}</span>
                    {p.data_pedido && <span>· {formatarData(p.data_pedido)}</span>}
                  </div>
                </div>
                <div className="shrink-0">
                  <BadgeSituacao nome={situacao?.nome ?? p.status_base ?? "—"} />
                </div>
              </div>
              {!ocultarValores && (
                <div className="mt-2 text-right text-sm">
                  <span className="font-medium text-gray-900">{formatBRL(p.valor_total ?? 0)}</span>
                  <span className="ml-2 text-xs">{celulaSaldo(p)}</span>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
