"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { formatBRL, formatarData } from "@/lib/format";
import {
  entregaHabilitada,
  ehSegmentoEntrega,
  ehColuna,
  type ModeloSituacoes,
} from "@/lib/vhsys/situacoes-modelo";
import { moverSituacaoPedido } from "@/lib/vhsys/acoes";
import { hrefNovaEntrega } from "./PedidoCard";
import { BadgeSituacao } from "./BadgeSituacao";
import { Modal } from "@/components/ui/Modal";
import { Select } from "@/components/ui/Select";
import { ComprovantesEntrega } from "./ComprovantesEntrega";
import { destinoReal } from "@/lib/pedidos/multiconta";
import type { PedidoKanban, SituacaoRow, TraducaoSituacoes } from "@/lib/types/pedidos";

interface PedidoModalProps {
  pedido: PedidoKanban;
  situacoes: SituacaoRow[];
  onClose: () => void;
  /** Se true, exibe controles de mover situação (admin ou vendedor). */
  podeEscrever?: boolean;
  modelo: ModeloSituacoes;
  /** true (vendedor): oculta destinos de pagamento parcial/aprovado. */
  restricaoPagamento?: boolean;
  /** true (admin/superadmin): mostra o botão de cadastrar entrega. */
  podeCadastrarEntrega?: boolean;
  /** Mural multi-conta (entregador): canônico → id real por conta. */
  traducaoSituacoes?: TraducaoSituacoes;
  /** Entregador: sem o bloco financeiro (total, recebido, saldo, parcelas). */
  ocultarValores?: boolean;
  /** Abre o modal de cadastro de entrega (sem sair da página). */
  onCadastrarEntrega?: (pedido: PedidoKanban) => void;
}

export function PedidoModal({ pedido, situacoes, onClose, podeEscrever, modelo, restricaoPagamento, podeCadastrarEntrega, traducaoSituacoes, ocultarValores = false, onCadastrarEntrega }: PedidoModalProps) {
  const router = useRouter();
  const situacao = situacoes.find((s) => s.id_vhsys === pedido.situacao_id);
  const fin = pedido.financeiro;
  // Cor do saldo: a prazo (boleto/faturado) = laranja; vermelho só quando é
  // cobrança à vista pendente na entrega (deveria receber agora e não recebeu).
  // Verde = quitado. (A regra de "não conciliado" depende do Open Finance, ainda
  // não implementado — por ora o proxy é a cobrança à vista pendente.)
  const saldoPedido = fin?.saldo ?? 0;
  const emEntrega = ehSegmentoEntrega(modelo, pedido.situacao_id);
  const cobrarNaEntrega = emEntrega && pedido.cobrancaNaEntrega;
  const saldoCor =
    saldoPedido <= 0
      ? "text-green-700"
      : cobrarNaEntrega
        ? "text-red-700"
        : "text-amber-700";
  // Acabou de ser movido para Entregue por este modal: fica aberto para anexar
  // o comprovante de entrega.
  const [movidoEntregue, setMovidoEntregue] = useState(false);
  // Entregue é situação final — não pode mais mover.
  const entregue = pedido.situacao_id === modelo.entregueId || movidoEntregue;

  // Controle de mover situação — só visível para admin
  const [erroMover, setErroMover] = useState<string | null>(null);
  const [situacaoPendente, setSituacaoPendente] = useState<number | null>(null);
  const [, startTransition] = useTransition();

  // Separação de funções (restricaoPagamento = não é superadmin/financeiro):
  // 1) um pedido em "aguardando pagamento" não pode ser movido — só o financeiro
  //    (ou superadmin) aprova; 2) os destinos de aprovação de pagamento somem.
  const bloqueadoAguardando =
    restricaoPagamento && pedido.situacao_id === modelo.aguardandoPagamentoId;
  const opcoesDestino = bloqueadoAguardando
    ? []
    : situacoes.filter(
        (s) =>
          ehColuna(modelo, s.id_vhsys) &&
          s.id_vhsys !== modelo.canceladoId &&
          s.id_vhsys !== pedido.situacao_id &&
          !(
            restricaoPagamento &&
            (s.id_vhsys === modelo.pagamentoAprovadoId ||
              s.id_vhsys === modelo.pagamentoParcialId)
          )
      );

  function handleMoverSituacao(novaSituacaoId: number) {
    setErroMover(null);
    setSituacaoPendente(novaSituacaoId);
    startTransition(async () => {
      // Mural multi-conta: grava na conta DONA do pedido, com o id real.
      const destino = destinoReal(pedido, novaSituacaoId, traducaoSituacoes);
      if (destino.situacaoId === null) {
        setSituacaoPendente(null);
        setErroMover("Esta etapa não existe na conta deste pedido.");
        return;
      }
      const resultado = await moverSituacaoPedido(pedido.id_vhsys, destino.situacaoId, undefined, destino.contaId);
      setSituacaoPendente(null);
      // resultado undefined = sessão expirada (POST redirecionado p/ /login).
      if (!resultado?.ok) {
        setErroMover(
          resultado?.erro ?? "Sessão expirada ou falha de conexão. Recarregue a página e entre novamente."
        );
        return;
      }
      router.refresh();
      if (novaSituacaoId === modelo.entregueId) setMovidoEntregue(true);
      else onClose();
    });
  }

  // Fechar = X / Esc / fora.
  const podeMover = Boolean(podeEscrever) && !entregue && opcoesDestino.length > 0;
  const blocoEntrega = podeCadastrarEntrega
    ? pedido.entregaRegistrada ? (
        <span className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-green-200 bg-green-50 px-4 py-2 text-sm font-medium text-green-700">
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
          Entrega registrada
        </span>
      ) : entregaHabilitada(modelo, pedido.situacao_id) ? (
        <button
          type="button"
          onClick={() => (onCadastrarEntrega ? onCadastrarEntrega(pedido) : router.push(hrefNovaEntrega(pedido)))}
          className="btn-primary"
        >
          Cadastrar Entrega
        </button>
      ) : null
    : null;

  // Rodapé só com a entrega, pequeno e à direita.
  const rodape = blocoEntrega ? <div className="flex justify-end">{blocoEntrega}</div> : undefined;

  const nomeSituacao = situacao?.nome ?? pedido.status_base ?? "—";

  return (
    <Modal
      titulo={`Pedido #${pedido.numero}`}
      subtitulo={pedido.nome_cliente}
      onClose={onClose}
      tamanho="md"
      rodape={rodape}
      centralizado
    >
      <div className="space-y-5">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
          <div>
            <dt className="text-xs uppercase tracking-wider text-gray-400">Situação</dt>
            <dd className="mt-1">
              <BadgeSituacao nome={nomeSituacao} />
              {pedido.origem_situacao === "legado" && (
                <span className="ml-1 text-xs text-gray-400">(derivada)</span>
              )}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wider text-gray-400">Data</dt>
            <dd className="mt-1 font-medium text-gray-900">
              {pedido.data_pedido ? formatarData(pedido.data_pedido) : "—"}
            </dd>
          </div>
          <div className="col-span-2">
            <dt className="text-xs uppercase tracking-wider text-gray-400">Vendedor</dt>
            <dd className="mt-1 font-medium text-gray-900">{pedido.vendedor_nome ?? "—"}</dd>
          </div>
        </dl>

          {/* Pedido entregue: comprovante de que o cliente recebeu */}
          {entregue && (
            <>
              {movidoEntregue && (
                <p className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">
                  Pedido marcado como entregue. Anexe abaixo o comprovante de recebimento do cliente.
                </p>
              )}
              <ComprovantesEntrega
                pedidoId={pedido.id}
                podeExcluir={Boolean(podeCadastrarEntrega)}
                onMudou={() => router.refresh()}
              />
            </>
          )}

          {/* Financeiro — display-only (Contas a Receber); o gate usa só a situação */}
          {!ocultarValores && (
          <div className="rounded-lg border border-gray-200 bg-gray-50 p-4">
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-gray-500">
              Financeiro
            </h3>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-gray-600">Total do pedido</dt>
                <dd className="font-semibold text-gray-900">
                  {formatBRL(pedido.valor_total ?? 0)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-gray-600">Recebido</dt>
                <dd className="font-semibold text-green-700">
                  {formatBRL(fin?.recebido ?? 0)}
                </dd>
              </div>
              <div className="flex justify-between border-t border-gray-200 pt-2">
                <dt className="font-medium text-gray-700">Saldo</dt>
                <dd className={`font-bold ${saldoCor}`}>
                  {formatBRL(saldoPedido)}
                </dd>
              </div>
            </dl>

            {pedido.parcelas.length > 0 && (
              <div className="mt-3 border-t border-gray-200 pt-3">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-500">
                  Parcelas
                </p>
                <ul className="space-y-1 text-sm">
                  {pedido.parcelas.map((parc, i) => {
                    const pago = parc.valor_pago >= parc.valor - 0.01;
                    return (
                      <li key={i} className="flex items-center justify-between gap-2">
                        <span className="text-gray-600">
                          {parc.vencimento ? formatarData(parc.vencimento) : "sem vencimento"}
                          {parc.forma_pagamento && (
                            <span className="ml-1 text-xs text-gray-400">
                              · {parc.forma_pagamento}
                            </span>
                          )}
                        </span>
                        <span className={`font-medium ${pago ? "text-green-700" : "text-gray-900"}`}>
                          {formatBRL(parc.valor)}
                          {pago && <span className="ml-1 text-xs font-normal">(pago)</span>}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {fin?.divergente && (
              <p className="mt-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                As contas a receber ({formatBRL(fin.total_contas)}) não batem com o
                total do pedido — confira o lançamento no VHSYS.
              </p>
            )}
            {(!fin || fin.total_contas === 0) && (
              <p className="mt-3 text-xs text-gray-500">
                Nenhuma conta a receber vinculada a este pedido (pagamentos via
                NF-e ainda não são associados — lacuna conhecida).
              </p>
            )}
          </div>
          )}

          {pedido.obs && (
            <div>
              <p className="text-xs uppercase tracking-wider text-gray-400">Observações</p>
              <p className="whitespace-pre-line text-sm text-gray-700">{pedido.obs}</p>
            </div>
          )}

        {/* Mover situação: último bloco do corpo; a lista abre para cima, sobre o
            conteúdo acima (assim não é cortada pela área que rola). */}
        {podeMover && (
          <div>
            <p className="mb-1 text-xs uppercase tracking-wider text-gray-400">Mover situação</p>
            <Select
              ariaLabel="Mover situação"
              placeholder={situacaoPendente !== null ? "Movendo…" : "Escolha a nova situação"}
              value=""
              options={opcoesDestino.map((s) => ({ value: String(s.id_vhsys), label: s.nome }))}
              onChange={(v) => handleMoverSituacao(Number(v))}
              abrirParaCima
              disabled={situacaoPendente !== null}
            />
            {erroMover && (
              <p className="mt-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{erroMover}</p>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
