"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import styles from "@/components/layout/sidebar.module.css";

/**
 * Botão de menu do celular: liga `data-menu-open` na raiz do shell e o CSS transforma a barra em
 * gaveta. Fecha com Esc (devolvendo o foco ao botão), ao tocar fora e ao trocar de página.
 */
export function MenuMobile({ shellId, sidebarId }: { shellId: string; sidebarId: string }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    const shell = document.getElementById(shellId);
    if (!shell) return;
    if (open) shell.setAttribute("data-menu-open", "");
    else shell.removeAttribute("data-menu-open");
    if (!open) return;
    document.getElementById(sidebarId)?.querySelector<HTMLElement>("nav button")?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, shellId, sidebarId]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={styles.menuButton}
        aria-expanded={open}
        aria-controls={sidebarId}
        aria-label={open ? "Fechar menu" : "Abrir menu"}
        onClick={() => setOpen((v) => !v)}
      >
        <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d={open ? "M6 18L18 6M6 6l12 12" : "M4 6h16M4 12h16M4 18h16"}
          />
        </svg>
      </button>
      {open && (
        <button type="button" className={styles.scrim} aria-label="Fechar menu" tabIndex={-1} onClick={() => setOpen(false)} />
      )}
    </>
  );
}
