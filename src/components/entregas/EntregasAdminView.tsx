"use client";
// Visão de entregas do ADMIN: alterna entre o calendário semanal e a lista
// completa (tabela + filtros + métricas) via uma mini-navbar (ViewToggle).

import { useState } from "react";
import { ViewToggle } from "@/components/crm/ViewToggle";
import { TabelaSemanalEntregas } from "@/components/entregas/TabelaSemanalEntregas";
import { EntregasClient } from "@/components/entregas/EntregasClient";
import { type ContaInfoMap } from "@/components/entregas/ContaBadge";
import type { FiltrosCrm } from "@/lib/crm/filtros";
import type { Metrica } from "@/lib/crm/metricas";
import type { Entrega } from "@/lib/types/database";

interface Props {
  /** Entregas da semana corrente (seg–sáb) para o calendário. */
  semana: Entrega[];
  inicioSemana: string;
  /** Dados da lista completa. */
  lista: Entrega[];
  filtros: FiltrosCrm;
  metricas: Metrica[];
  podeNovaEntrega: boolean;
  contas: ContaInfoMap;
  mostrarConta: boolean;
  /** Opções do filtro "Conta" (slug + rótulo). */
  contasOpcoes: { slug: string; label: string }[];
}

type Visao = "calendario" | "lista";

const OPCOES = [
  {
    valor: "calendario",
    label: "Calendário",
    icone: (
      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
      </svg>
    ),
  },
  {
    valor: "lista",
    label: "Lista",
    icone: (
      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
      </svg>
    ),
  },
];

export function EntregasAdminView({
  semana,
  inicioSemana,
  lista,
  filtros,
  metricas,
  podeNovaEntrega,
  contas,
  mostrarConta,
  contasOpcoes,
}: Props) {
  const [visao, setVisao] = useState<Visao>("calendario");

  return (
    <div className="space-y-4">
      <ViewToggle
        opcoes={OPCOES}
        valor={visao}
        onChange={(v) => setVisao(v as Visao)}
        variante="segmentado"
      />

      {/* As duas visões ficam montadas (só uma visível): a semana navegada no
          calendário é preservada ao ir para a lista e voltar. */}
      <div className={visao === "calendario" ? undefined : "hidden"}>
        <TabelaSemanalEntregas
          entregas={semana}
          inicioSemana={inicioSemana}
          isAdmin
          contas={contas}
          mostrarConta={mostrarConta}
        />
      </div>
      <div className={visao === "lista" ? undefined : "hidden"}>
        <EntregasClient
          entregas={lista}
          filtros={filtros}
          metricas={metricas}
          podeNovaEntrega={podeNovaEntrega}
          isAdmin
          contas={contas}
          mostrarConta={mostrarConta}
          contasOpcoes={contasOpcoes}
        />
      </div>
    </div>
  );
}
