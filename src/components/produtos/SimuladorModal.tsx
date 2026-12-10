"use client";
// Simulador de preço (aba Produtos): mesmas fórmulas da precificação, sem salvar
// nada. Informe custo/frete/impostos e o preço de venda (vê a margem) OU a margem
// desejada (vê o preço de venda). Taxas começam com o padrão da conta escolhida.

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { formatBRL } from "@/lib/format";
import {
  custoLiquido,
  difalPct,
  margem,
  precoEquilibrio,
  somaTaxas,
  vendaParaMargem,
  type ConfigPrecificacao,
  type TaxasProduto,
} from "@/lib/produtos/precificacao";
import { BadgeConta } from "./BadgeConta";
import { CampoNumero } from "./CampoNumero";

interface Props {
  configs: ConfigPrecificacao[];
  slugs: Map<string, string>;
  onFechar: () => void;
}

const pct = (f: number) => Math.round(f * 10000) / 100; // fração → % (2 casas)

export function SimuladorModal({ configs, slugs, onFechar }: Props) {
  const [contaId, setContaId] = useState(configs[0]?.contaId ?? "");
  const config = configs.find((c) => c.contaId === contaId) ?? configs[0];

  // Valores em R$ e em % (como digitados); null = vazio.
  const [custo, setCusto] = useState<number | null>(null);
  const [frete, setFrete] = useState<number | null>(null);
  const [credito, setCredito] = useState<number | null>(null);
  const [icms, setIcms] = useState<number | null>(config ? pct(config.icmsAtual) : null);
  const [op, setOp] = useState<number | null>(config ? pct(config.custoOpPadrao) : null);
  const [com, setCom] = useState<number | null>(config ? pct(config.comissaoPadrao) : null);
  const [imp, setImp] = useState<number | null>(config ? pct(config.impostoSaidaPadrao) : null);
  const [venda, setVenda] = useState<number | null>(null);
  const [margemPct, setMargemPct] = useState<number | null>(null);
  // O que o usuário fixou por último: a venda (calcula a margem) ou a margem (calcula a venda).
  const [fixo, setFixo] = useState<"venda" | "margem">("venda");

  function trocarConta(id: string) {
    const c = configs.find((x) => x.contaId === id);
    if (!c) return;
    setContaId(id);
    setIcms(pct(c.icmsAtual));
    setOp(pct(c.custoOpPadrao));
    setCom(pct(c.comissaoPadrao));
    setImp(pct(c.impostoSaidaPadrao));
  }

  function limpar() {
    setCusto(null);
    setFrete(null);
    setCredito(null);
    setVenda(null);
    setMargemPct(null);
    setFixo("venda");
    trocarConta(contaId);
  }

  const t: TaxasProduto = {
    precoCusto: custo,
    frete,
    creditoIcms: credito === null ? null : credito / 100,
    custoOp: (op ?? 0) / 100,
    comissao: (com ?? 0) / 100,
    impostoSaida: (imp ?? 0) / 100,
  };
  const icmsF = (icms ?? 0) / 100;
  const liq = custoLiquido(t, icmsF);
  const equilibrio = precoEquilibrio(t, icmsF);
  const pctDifal = difalPct(t.creditoIcms, icmsF);

  // Venda e margem ligadas: a que não foi fixada é calculada.
  const vendaFinal = fixo === "venda" ? venda : margemPct === null ? null : vendaParaMargem(t, icmsF, margemPct / 100);
  const margemFinal = fixo === "margem" ? (margemPct === null ? null : margemPct / 100) : margem(t, icmsF, venda);
  const lucro = vendaFinal !== null && margemFinal !== null ? vendaFinal * margemFinal : null;
  const taxasInvalidas = somaTaxas(t) + (fixo === "margem" ? (margemPct ?? 0) / 100 : 0) >= 1;

  const campo = (label: string, el: React.ReactNode, dica?: string) => (
    <div>
      <label className="mb-1 block text-xs font-medium text-gray-600">{label}</label>
      {el}
      {dica && <p className="mt-1 text-[11px] text-gray-400">{dica}</p>}
    </div>
  );

  return (
    <Modal
      titulo="Simulador de preço"
      subtitulo="Descubra a margem de um preço ou o preço para uma margem. Nada é salvo."
      onClose={onFechar}
      tamanho="md"
      centralizado
      rodape={
        <div className="flex justify-end gap-3">
          <button type="button" onClick={limpar} className="btn-secondary">
            Limpar
          </button>
          <button type="button" onClick={onFechar} className="btn-primary">
            Fechar
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        {/* Conta: define as taxas padrão */}
        {configs.length > 1 && (
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-gray-600">Conta</span>
            {configs.map((c) => (
              <button
                key={c.contaId}
                type="button"
                onClick={() => trocarConta(c.contaId)}
                className={`rounded-lg border px-2 py-1 transition-colors ${
                  c.contaId === contaId ? "border-primary-300 bg-primary-50" : "border-gray-200 opacity-60 hover:opacity-100"
                }`}
                aria-pressed={c.contaId === contaId}
              >
                <BadgeConta slug={slugs.get(c.contaId) ?? ""} />
              </button>
            ))}
            <span className="text-[11px] text-gray-400">preenche as taxas padrão da conta</span>
          </div>
        )}

        {/* Compra */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {campo("Preço de custo", <CampoNumero value={custo} onChange={setCusto} prefixo="R$" placeholder="0,00" />)}
          {campo("Frete por unidade", <CampoNumero value={frete} onChange={setFrete} prefixo="R$" placeholder="0,00" />)}
          {campo(
            "Crédito de ICMS",
            <CampoNumero value={credito} onChange={setCredito} sufixo="%" placeholder="interna" />,
            "Vazio = compra interna (sem DIFAL)"
          )}
        </div>

        {/* Taxas */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {campo("ICMS atual", <CampoNumero value={icms} onChange={setIcms} sufixo="%" />)}
          {campo("Custos op.", <CampoNumero value={op} onChange={setOp} sufixo="%" />)}
          {campo("Comissão", <CampoNumero value={com} onChange={setCom} sufixo="%" />)}
          {campo("Imposto saída", <CampoNumero value={imp} onChange={setImp} sufixo="%" />)}
        </div>

        {/* Venda ⇄ margem */}
        <div className="grid grid-cols-2 gap-3 rounded-lg border border-primary-100 bg-primary-50/50 p-3">
          {campo(
            "Preço de venda",
            <CampoNumero
              value={vendaFinal === null ? null : Math.round(vendaFinal * 100) / 100}
              onChange={(v) => {
                setFixo("venda");
                setVenda(v);
              }}
              prefixo="R$"
              placeholder="0,00"
            />,
            fixo === "margem" ? "calculado pela margem" : "digite para ver a margem"
          )}
          {campo(
            "Margem",
            <CampoNumero
              value={margemFinal === null ? null : Math.round(margemFinal * 10000) / 100}
              onChange={(v) => {
                setFixo("margem");
                setMargemPct(v);
              }}
              sufixo="%"
              placeholder="0,00"
            />,
            fixo === "venda" ? "calculada pelo preço" : "digite para ver o preço"
          )}
        </div>

        {/* Resultado */}
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-4">
          <Resultado rotulo="Custo líquido" valor={liq === null ? "—" : formatBRL(liq)}
            dica={liq === null ? undefined : `custo + frete + DIFAL ${pct(pctDifal).toLocaleString("pt-BR")}%`} />
          <Resultado rotulo="Equilíbrio" valor={equilibrio === null ? "—" : formatBRL(equilibrio)} dica="margem zero" />
          <Resultado rotulo="Despesas de venda" valor={`${pct(somaTaxas(t)).toLocaleString("pt-BR")}%`} dica="op. + comissão + imposto" />
          <Resultado
            rotulo="Lucro por unidade"
            valor={lucro === null ? "—" : formatBRL(lucro)}
            destaque={lucro === null ? undefined : lucro >= 0 ? "ok" : "ruim"}
          />
        </dl>

        {taxasInvalidas && (
          <p className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">
            Despesas de venda + margem chegam a 100% — não existe preço que feche essa conta.
          </p>
        )}
      </div>
    </Modal>
  );
}

function Resultado({ rotulo, valor, dica, destaque }: { rotulo: string; valor: string; dica?: string; destaque?: "ok" | "ruim" }) {
  return (
    <div>
      <dt className="text-xs text-gray-500">{rotulo}</dt>
      <dd
        className={`text-base font-semibold tabular-nums ${
          destaque === "ruim" ? "text-red-600" : destaque === "ok" ? "text-emerald-700" : "text-gray-900"
        }`}
      >
        {valor}
      </dd>
      {dica && <p className="text-[11px] text-gray-400">{dica}</p>}
    </div>
  );
}
