"use client";

import { useEffect, useState } from "react";
import { EntregaForm, type EntregaPrefill } from "@/components/entregas/EntregaForm";
import { Modal } from "@/components/ui/Modal";
import { Spinner } from "@/components/ui/Spinner";
import { vinculoEntregaDoPedido } from "@/lib/entregas/vinculo-pedido-acao";
import type { PedidoKanban } from "@/lib/types/pedidos";

/** Dados do pedido que pré-preenchem a entrega (os mesmos do antigo link /entregas/nova). */
function prefillBase(pedido: PedidoKanban): EntregaPrefill {
  const c = pedido.cliente;
  return {
    nome_cliente: pedido.nome_cliente,
    numero_orcamento: String(pedido.numero),
    pedido_id: pedido.id,
    cpf_cnpj: c?.cnpj_cpf ?? undefined,
    bairro: c?.bairro ?? undefined,
    endereco: c?.endereco ? `${c.endereco}${c.numero ? `, ${c.numero}` : ""}` : undefined,
    conta_id: pedido.conta_id,
  };
}

/**
 * Cadastro de entrega em modal, sem sair da página. Igual na aba Entregas e
 * em Pedidos; com `pedido`, já vem preenchido e vinculado ao orçamento de origem.
 */
export function NovaEntregaModal({ onClose, pedido }: { onClose: () => void; pedido?: PedidoKanban }) {
  const [prefill, setPrefill] = useState<EntregaPrefill | undefined>(pedido ? undefined : {});
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!pedido) return;
    let ativo = true;
    const base = prefillBase(pedido);
    vinculoEntregaDoPedido(pedido.id, pedido.conta_id)
      .then((res) => {
        if (!ativo) return;
        if (!res.ok) {
          setErro(res.erro);
          setPrefill(base);
          return;
        }
        setPrefill({
          ...base,
          pedido_id_vhsys: res.pedidoIdVhsys,
          orcamento_numero: res.orcamentoNumero,
          conta_id: res.contaId ?? base.conta_id,
        });
      })
      .catch(() => ativo && setPrefill(base));
    return () => {
      ativo = false;
    };
  }, [pedido]);

  return (
    <Modal
      titulo="Nova Entrega"
      subtitulo={pedido ? `Pedido #${pedido.numero} · ${pedido.nome_cliente}` : undefined}
      onClose={onClose}
      tamanho="lg"
      corpoCinza
    >
      {erro && (
        <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">{erro}</p>
      )}
      {prefill ? (
        <EntregaForm mode="create" prefill={prefill} onConcluido={onClose} onCancelar={onClose} />
      ) : (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-gray-500">
          <Spinner className="h-5 w-5" /> Carregando dados do pedido…
        </div>
      )}
    </Modal>
  );
}
