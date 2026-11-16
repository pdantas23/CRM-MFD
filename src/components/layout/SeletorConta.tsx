"use client";

import { useState } from "react";
import { selecionarConta } from "@/lib/accounts/acoes";

export interface ContaOpcao {
  id: string;
  slug: string;
  nomeEmpresa: string | null;
  themeColor: string;
}

interface SeletorContaProps {
  contas: ContaOpcao[];
  slugAtivo: string;
}

/**
 * Dropdown de troca de conta ativa (sidebar). Só aparece quando o usuário tem
 * acesso a mais de uma conta. Cada item submete a Server Action que troca o
 * cookie e recarrega.
 */
export function SeletorConta({ contas, slugAtivo }: SeletorContaProps) {
  const [aberto, setAberto] = useState(false);
  if (contas.length <= 1) return null;

  const ativa = contas.find((c) => c.slug === slugAtivo);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setAberto((v) => !v)}
        aria-expanded={aberto}
        className="flex h-9 w-full items-center gap-2 rounded-lg px-2 text-[13px] text-white/75 transition-colors hover:bg-white/[0.06] hover:text-white"
      >
        <span
          className="h-3.5 w-3.5 shrink-0 rounded-full border border-white/30"
          style={{ backgroundColor: ativa?.themeColor }}
          aria-hidden="true"
        />
        <span className="min-w-0 flex-1 truncate text-left">Trocar conta</span>
        <svg className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 9l4-4 4 4m0 6l-4 4-4-4" />
        </svg>
      </button>

      {aberto && (
        <div className="absolute left-0 top-full z-50 mt-1 w-full overflow-hidden rounded-lg border border-gray-200 bg-white shadow-lg">
          {contas.map((conta) => (
            <form key={conta.id} action={selecionarConta.bind(null, conta.slug)}>
              <button
                type="submit"
                className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm transition-colors hover:bg-gray-50 ${
                  conta.slug === slugAtivo ? "font-semibold text-gray-900" : "text-gray-700"
                }`}
              >
                <span
                  className="h-4 w-4 shrink-0 rounded-full border border-black/10"
                  style={{ backgroundColor: conta.themeColor }}
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1 truncate">
                  {conta.nomeEmpresa ?? conta.slug}
                </span>
                <span className="shrink-0 font-mono text-xs uppercase text-gray-400">{conta.slug}</span>
              </button>
            </form>
          ))}
        </div>
      )}
    </div>
  );
}
