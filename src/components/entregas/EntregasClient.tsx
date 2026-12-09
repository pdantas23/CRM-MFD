"use client";
// Gerencia a tabela de entregas com toolbar e métricas padronizados.
// Recebe dados já buscados pelo server component.

import { Suspense, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { EntityToolbar } from "@/components/crm/EntityToolbar";
import { EntityMetrics } from "@/components/crm/EntityMetrics";
import { FiltrosEntrega } from "@/components/crm/FiltrosEntrega";
import { FiltrosUrlProvider } from "@/components/crm/FiltrosUrlProvider";
import { OverlayCarregando } from "@/components/crm/OverlayCarregando";
import {
  PeriodoBadge,
  StatusBadge,
  statusRowClass,
  AtrasadaBadge,
  EntregueBadge,
  ehAtrasada,
} from "@/components/ui/Badge";
import { Select } from "@/components/ui/Select";
import { Modal } from "@/components/ui/Modal";
import { Spinner } from "@/components/ui/Spinner";
import { EntregaModal } from "@/components/entregas/EntregaModal";
import { NovaEntregaModal } from "@/components/entregas/NovaEntregaModal";
import { ContaBadge, type ContaInfoMap } from "@/components/entregas/ContaBadge";
import {
  marcarEntregaEntregue,
  desmarcarEntregaEntregue,
  moverEntrega,
  excluirEntrega,
} from "@/lib/entregas/acoes";
import { hojeISOSaoPaulo } from "@/lib/entregas/hoje";
import type { FiltrosCrm } from "@/lib/crm/filtros";
import type { Metrica } from "@/lib/crm/metricas";
import type { Entrega, Periodo } from "@/lib/types/database";

interface EntregasClientProps {
  entregas: Entrega[];
  filtros: FiltrosCrm;
  metricas: Metrica[];
  podeNovaEntrega: boolean;
  isAdmin: boolean;
  contas: ContaInfoMap;
  mostrarConta: boolean;
  contasOpcoes: { slug: string; label: string }[];
}

const STATUS_OPCOES = [
  { id: "entrega_final", nome: "Entrega Final" },
  { id: "entrega_parcial", nome: "Entrega Parcial" },
];

const PERIODO_OPCOES = [
  { value: "manha", label: "Manhã" },
  { value: "tarde", label: "Tarde" },
  { value: "noite", label: "Noite" },
];

function formatDate(dateStr: string) {
  const [year, month, day] = dateStr.split("-");
  return `${day}/${month}/${year}`;
}

/** Linha de opção do modal de ações: ícone + título + descrição. */
function OpcaoAcao({
  titulo,
  descricao,
  icone,
  cor = "text-gray-600 bg-gray-100",
  onClick,
  disabled,
}: {
  titulo: string;
  descricao: string;
  /** Path SVG (24x24, traço). */
  icone: string;
  cor?: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left transition-colors hover:bg-gray-50 disabled:opacity-50"
      >
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${cor}`}>
          <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={icone} />
          </svg>
        </span>
        <span className="min-w-0">
          <span className="block text-sm font-medium text-gray-900">{titulo}</span>
          <span className="block text-xs text-gray-500">{descricao}</span>
        </span>
      </button>
    </li>
  );
}

function LinhaEntrega({
  entrega,
  isAdmin,
  hojeIso,
  contas,
  mostrarConta,
  onAbrir,
  onAviso,
  layout = "tabela",
}: {
  /** "tabela" (desktop) ou "cartao" (celular). */
  layout?: "tabela" | "cartao";
  entrega: Entrega;
  isAdmin: boolean;
  hojeIso: string;
  contas: ContaInfoMap;
  mostrarConta: boolean;
  onAbrir: () => void;
  onAviso: (msg: string | null) => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [remarcando, setRemarcando] = useState(false);
  const [acoesAbertas, setAcoesAbertas] = useState(false);
  const [confirmandoExclusao, setConfirmandoExclusao] = useState(false);

  function fecharAcoes() {
    setAcoesAbertas(false);
    setRemarcando(false);
    setConfirmandoExclusao(false);
  }

  function excluir() {
    onAviso(null);
    startTransition(async () => {
      const res = await excluirEntrega(entrega.id);
      if (!res.ok) onAviso(res.erro ?? "Não foi possível excluir a entrega.");
      fecharAcoes();
      router.refresh();
    });
  }
  const [novaData, setNovaData] = useState(entrega.data);
  const [novoPeriodo, setNovoPeriodo] = useState<Periodo>(entrega.periodo);

  const atrasada = ehAtrasada(entrega, hojeIso);
  const entregue = Boolean(entrega.entregue_em);

  function stop(e: React.MouseEvent) {
    e.stopPropagation();
  }

  function marcar() {
    onAviso(null);
    startTransition(async () => {
      const res = await marcarEntregaEntregue(entrega.id);
      if (!res.ok) onAviso(res.erro);
      else if (res.aviso) onAviso(res.aviso);
      fecharAcoes();
      router.refresh();
    });
  }

  function desmarcar() {
    onAviso(null);
    startTransition(async () => {
      const res = await desmarcarEntregaEntregue(entrega.id);
      if (!res.ok && res.erro) onAviso(res.erro);
      fecharAcoes();
      router.refresh();
    });
  }

  function salvarRemarcacao() {
    onAviso(null);
    startTransition(async () => {
      const res = await moverEntrega(entrega.id, novaData, novoPeriodo);
      if (!res.ok && res.erro) onAviso(res.erro);
      else fecharAcoes();
      router.refresh();
    });
  }

  // Linha atrasada ganha realce vermelho (sobrepõe a cor por status).
  const rowClass = atrasada
    ? "bg-red-50 hover:bg-red-100 border-l-4 border-red-400"
    : statusRowClass[entrega.status];

  // Botão "⋯" + modal de ações (mesmo conteúdo na tabela e no cartão).
  const acoes = (
    <>
      {isAdmin && (
        <button
          type="button"
          onClick={() => setAcoesAbertas(true)}
          disabled={pending}
          aria-haspopup="dialog"
          aria-label={`Ações da entrega de ${entrega.nome_cliente}`}
          title="Ações"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-500 transition-colors hover:bg-gray-50 hover:text-gray-800 disabled:opacity-50"
        >
          {pending ? (
            <Spinner className="h-4 w-4" />
          ) : (
            <svg className="h-4 w-4" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="5" cy="12" r="1.75" />
              <circle cx="12" cy="12" r="1.75" />
              <circle cx="19" cy="12" r="1.75" />
            </svg>
          )}
        </button>
      )}

      {acoesAbertas && (
        <Modal
          titulo={confirmandoExclusao ? "Excluir entrega" : remarcando ? "Remarcar entrega" : "Ações"}
          subtitulo={`${entrega.nome_cliente} · ${formatDate(entrega.data)}`}
          onClose={fecharAcoes}
          tamanho="sm"
        >
          {confirmandoExclusao ? (
            <div className="space-y-4 text-left">
              <p className="text-sm text-gray-700">
                Apaga o cadastro desta entrega, os anexos e os produtos informados. Não pode ser desfeito.
                {entregue && " A situação do pedido no VHSYS não é alterada."}
              </p>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setConfirmandoExclusao(false)} disabled={pending} className="btn-secondary">
                  Voltar
                </button>
                <button type="button" onClick={excluir} disabled={pending} className="btn-danger">
                  {pending ? "Excluindo…" : "Excluir entrega"}
                </button>
              </div>
            </div>
          ) : remarcando ? (
            <div className="space-y-4 text-left">
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-sm font-medium text-gray-700">
                  Nova data
                  <input
                    type="date"
                    value={novaData}
                    onChange={(e) => setNovaData(e.target.value)}
                    className="input-base mt-1.5"
                  />
                </label>
                <div className="text-sm font-medium text-gray-700">
                  Período
                  <Select
                    options={PERIODO_OPCOES}
                    value={novoPeriodo}
                    onChange={(v) => setNovoPeriodo(v as Periodo)}
                    className="mt-1.5"
                    ariaLabel="Período"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setRemarcando(false)} className="btn-secondary">
                  Voltar
                </button>
                <button type="button" onClick={salvarRemarcacao} disabled={pending} className="btn-primary">
                  {pending ? "Salvando…" : "Salvar"}
                </button>
              </div>
            </div>
          ) : (
            <ul className="-mx-2 space-y-1 text-left">
              <OpcaoAcao
                titulo="Ver detalhes"
                descricao="Itens, anexos e histórico da entrega"
                icone="M15 12a3 3 0 11-6 0 3 3 0 016 0zM2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                onClick={() => {
                  fecharAcoes();
                  onAbrir();
                }}
              />
              {entregue ? (
                <OpcaoAcao
                  titulo="Desmarcar entrega"
                  descricao="Volta a entrega para pendente"
                  icone="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6"
                  onClick={desmarcar}
                  disabled={pending}
                />
              ) : (
                <OpcaoAcao
                  titulo="Marcar como entregue"
                  descricao="Registra a entrega como concluída"
                  icone="M5 13l4 4L19 7"
                  cor="text-emerald-600 bg-emerald-50"
                  onClick={marcar}
                  disabled={pending}
                />
              )}
              {atrasada && !entregue && (
                <OpcaoAcao
                  titulo="Remarcar"
                  descricao="Escolher nova data e período"
                  icone="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
                  cor="text-red-600 bg-red-50"
                  onClick={() => setRemarcando(true)}
                />
              )}
              <OpcaoAcao
                titulo="Editar"
                descricao="Alterar os dados da entrega"
                icone="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
                onClick={() => router.push(`/entregas/${entrega.id}/editar`)}
              />
              <OpcaoAcao
                titulo="Excluir"
                descricao="Apagar o cadastro desta entrega"
                icone="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                cor="text-red-600 bg-red-50"
                onClick={() => setConfirmandoExclusao(true)}
              />
            </ul>
          )}
        </Modal>
      )}
    </>
  );

  // Celular: cartão (nome com a largura toda; selo da conta junto do CPF/CNPJ).
  if (layout === "cartao") {
    return (
      <li onClick={onAbrir} className={`cursor-pointer px-4 py-3 transition-colors ${rowClass}`}>
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold leading-snug text-gray-900">{entrega.nome_cliente}</p>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-gray-500">
              {mostrarConta && <ContaBadge contaId={entrega.conta_id} contas={contas} />}
              <span>{entrega.cpf_cnpj}</span>
            </div>
          </div>
          <div className="shrink-0" onClick={stop}>
            {acoes}
          </div>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-600">
          <span className="font-medium text-gray-900">{formatDate(entrega.data)}</span>
          {entrega.numero_orcamento && <span>Orç. {entrega.numero_orcamento}</span>}
          {entrega.bairro && <span className="truncate">{entrega.bairro}</span>}
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <PeriodoBadge periodo={entrega.periodo} />
          <StatusBadge status={entrega.status} />
          {entregue ? <EntregueBadge /> : atrasada ? <AtrasadaBadge /> : null}
        </div>
      </li>
    );
  }

  return (
    <tr
      onClick={onAbrir}
      className={`cursor-pointer transition-colors ${rowClass}`}
    >
      <td className="whitespace-nowrap px-4 py-3 text-sm text-gray-900">
        {formatDate(entrega.data)}
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center gap-1.5">
          {mostrarConta && <ContaBadge contaId={entrega.conta_id} contas={contas} />}
          <p className="text-sm font-medium text-gray-900">{entrega.nome_cliente}</p>
        </div>
        <p className="text-xs text-gray-500">{entrega.cpf_cnpj}</p>
      </td>
      <td className="whitespace-nowrap px-4 py-3 text-sm text-gray-700">
        {entrega.numero_orcamento}
      </td>
      <td className="px-4 py-3 text-sm text-gray-700">{entrega.bairro}</td>
      <td className="whitespace-nowrap px-4 py-3">
        <PeriodoBadge periodo={entrega.periodo} />
      </td>
      <td className="whitespace-nowrap px-4 py-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusBadge status={entrega.status} />
          {entregue ? <EntregueBadge /> : atrasada ? <AtrasadaBadge /> : null}
        </div>
      </td>
      <td className="px-4 py-3 text-right" onClick={stop}>
        {acoes}
      </td>
    </tr>
  );
}

function TabelaInterna({
  entregas,
  isAdmin,
  contas,
  mostrarConta,
}: {
  entregas: Entrega[];
  isAdmin: boolean;
  contas: ContaInfoMap;
  mostrarConta: boolean;
}) {
  const router = useRouter();
  const [modalEntrega, setModalEntrega] = useState<Entrega | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const hojeIso = hojeISOSaoPaulo();

  if (entregas.length === 0) {
    return (
      <div className="px-6 py-16 text-center">
        <svg className="mx-auto mb-4 h-12 w-12 text-gray-300" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
        </svg>
        <p className="text-sm font-medium text-gray-500">Nenhuma entrega encontrada</p>
        <p className="mt-1 text-sm text-gray-400">Tente ajustar os filtros ou crie uma nova entrega.</p>
      </div>
    );
  }

  return (
    <div>
      {aviso && (
        <div className="flex items-start justify-between gap-3 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
          <span>{aviso}</span>
          <button
            type="button"
            onClick={() => setAviso(null)}
            className="shrink-0 font-medium text-amber-700 hover:text-amber-900"
          >
            Fechar
          </button>
        </div>
      )}
      {/* Celular: lista de cartões. */}
      <ul className="divide-y divide-gray-100 md:hidden">
        {entregas.map((entrega) => (
          <LinhaEntrega
            key={entrega.id}
            layout="cartao"
            entrega={entrega}
            isAdmin={isAdmin}
            hojeIso={hojeIso}
            contas={contas}
            mostrarConta={mostrarConta}
            onAbrir={() => setModalEntrega(entrega)}
            onAviso={setAviso}
          />
        ))}
      </ul>

      {/* Desktop: tabela. */}
      <div className="hidden overflow-x-auto md:block">
      <table className="w-full">
        <thead>
          <tr className="border-b border-gray-100 bg-gray-50">
            <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">Data</th>
            <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">Cliente</th>
            <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">Orçamento</th>
            <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">Bairro</th>
            <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">Período</th>
            <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">Status</th>
            <th className="px-4 py-3 text-right text-xs font-medium uppercase tracking-wider text-gray-500">Ações</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {entregas.map((entrega) => (
            <LinhaEntrega
              key={entrega.id}
              entrega={entrega}
              isAdmin={isAdmin}
              hojeIso={hojeIso}
              contas={contas}
              mostrarConta={mostrarConta}
              onAbrir={() => setModalEntrega(entrega)}
              onAviso={setAviso}
            />
          ))}
        </tbody>
      </table>
      </div>

      {modalEntrega && (
        <EntregaModal
          entrega={modalEntrega}
          isAdmin={isAdmin}
          onClose={() => setModalEntrega(null)}
          onChanged={() => router.refresh()}
          contas={contas}
          mostrarConta={mostrarConta}
        />
      )}
    </div>
  );
}

export function EntregasClient({
  entregas,
  filtros,
  metricas,
  podeNovaEntrega,
  isAdmin,
  contas,
  mostrarConta,
  contasOpcoes,
}: EntregasClientProps) {
  const [novaAberta, setNovaAberta] = useState(false);
  // Celular: sem cards de métricas; a quantidade aparece no próprio card da lista.
  const total = metricas.find((m) => m.label === "Entregas")?.valor ?? String(entregas.length);

  return (
    <FiltrosUrlProvider>
      {/* Cards de métricas só no desktop, acima da busca/filtros. */}
      <div className="hidden sm:block">
        <EntityMetrics metricas={metricas} />
      </div>

      <EntityToolbar
        filtros={filtros}
        situacoes={STATUS_OPCOES}
        situacoesSelecionadas={filtros.situacoesStr}
        mostrarVendedor={false}
        placeholderBusca="Buscar cliente, bairro, endereço, orçamento…"
        filtrosEmModal
        acaoPrimaria={
          podeNovaEntrega ? (
            <button
              type="button"
              onClick={() => setNovaAberta(true)}
              aria-label="Nova Entrega"
              title="Nova Entrega"
              // Celular: só o ícone (40x40), na mesma linha da busca; desktop: ícone + texto.
              className="btn-primary w-10 px-0 sm:w-auto sm:px-4"
            >
              <svg className="h-5 w-5 sm:h-4 sm:w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
              <span className="hidden sm:inline">Nova Entrega</span>
            </button>
          ) : undefined
        }
        filtroEspecifico={
          <Suspense>
            <FiltrosEntrega
              contasOpcoes={mostrarConta ? contasOpcoes : []}
            />
          </Suspense>
        }
      />

      <OverlayCarregando>

        <div className="card overflow-hidden">
          {entregas.length > 0 && (
            <div className="border-b border-gray-100 px-4 py-2.5 sm:hidden">
              <span className="text-sm font-semibold text-gray-900">{total}</span>{" "}
              <span className="text-sm text-gray-500">{total === "1" ? "entrega" : "entregas"}</span>
            </div>
          )}
          <TabelaInterna
            entregas={entregas}
            isAdmin={isAdmin}
            contas={contas}
            mostrarConta={mostrarConta}
          />
        </div>
      </OverlayCarregando>

      {novaAberta && <NovaEntregaModal onClose={() => setNovaAberta(false)} />}
    </FiltrosUrlProvider>
  );
}
