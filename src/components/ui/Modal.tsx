"use client";

import { useEffect } from "react";

interface ModalProps {
  titulo: React.ReactNode;
  /** Linha menor abaixo do título (opcional). */
  subtitulo?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  /** Largura máxima no desktop. */
  tamanho?: "sm" | "md" | "lg";
  /**
   * Conteúdo sem rolagem interna (deixa dropdowns absolutos vazarem da caixa).
   * Use só para conteúdo curto, como filtros.
   */
  semRolagem?: boolean;
  /** Fundo do corpo (cinza para formulários com cards). */
  corpoCinza?: boolean;
  /** Centralizado também no celular (em vez da folha que sobe de baixo). */
  centralizado?: boolean;
  /** Rodapé fixo (ações principais), fora da área que rola. */
  rodape?: React.ReactNode;
}

const LARGURA = { sm: "sm:max-w-md", md: "sm:max-w-xl", lg: "sm:max-w-3xl" };

/**
 * Modal base: no celular sobe de baixo (folha) ou fica centralizado; no desktop, centralizado.
 * Fecha com Esc, no X e tocando fora. Animações em globals.css.
 */
export function Modal({
  titulo,
  subtitulo,
  onClose,
  children,
  tamanho = "md",
  semRolagem = false,
  corpoCinza = false,
  centralizado = false,
  rodape,
}: ModalProps) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className={`fixed inset-0 z-50 flex animate-overlay-in justify-center text-left bg-black/50 sm:items-center sm:p-4 ${
        centralizado ? "items-center p-4" : "items-end"
      }`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className={`flex w-full flex-col shadow-xl sm:animate-modal-in sm:rounded-xl ${
          centralizado ? "animate-modal-in rounded-xl" : "animate-sheet-in rounded-t-2xl"
        } ${
          LARGURA[tamanho]
        } ${semRolagem ? "" : "max-h-[92dvh]"} ${corpoCinza ? "bg-gray-50" : "bg-white"}`}
      >
        <div className="flex items-start justify-between gap-3 rounded-t-[inherit] border-b border-gray-100 bg-white px-5 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-semibold text-gray-900">{titulo}</h2>
            {subtitulo && <p className="mt-0.5 truncate text-sm text-gray-500">{subtitulo}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" className="shrink-0 text-gray-400 hover:text-gray-600">
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className={`p-4 sm:p-5 ${semRolagem ? "" : "flex-1 overflow-y-auto"}`}>{children}</div>
        {rodape && <div className="rounded-b-[inherit] border-t border-gray-100 bg-white px-5 py-4">{rodape}</div>}
      </div>
    </div>
  );
}
