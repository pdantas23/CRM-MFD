"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { SIDEBAR_COOKIE } from "@/components/layout/sidebar-cookie";
import styles from "@/components/layout/sidebar.module.css";

interface SidebarToggleProps {
  shellId: string;
  sidebarId: string;
  /** Estado lido do cookie no servidor (evita piscar na carga). */
  initialCollapsed: boolean;
}

/**
 * O logo é o botão de recolher/abrir a barra: parado mostra o símbolo; no hover/foco mostra o
 * ícone de painel. Só liga `data-collapsed` na raiz do shell (o CSS faz o resto) e grava a
 * preferência em cookie por um ano. Atalho: Ctrl+\ (Cmd+\ no Mac). No celular fica escondido.
 */
export function SidebarToggle({ shellId, sidebarId, initialCollapsed }: SidebarToggleProps) {
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const [atalho, setAtalho] = useState("Ctrl+\\");

  useEffect(() => {
    if (/Mac|iPhone|iPad/.test(navigator.platform)) setAtalho("⌘\\");
  }, []);

  useEffect(() => {
    const shell = document.getElementById(shellId);
    if (collapsed) shell?.setAttribute("data-collapsed", "");
    else shell?.removeAttribute("data-collapsed");
    document.cookie = `${SIDEBAR_COOKIE}=${collapsed ? "collapsed" : "expanded"}; path=/; max-age=31536000; samesite=lax`;
  }, [collapsed, shellId]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key === "\\") {
        e.preventDefault();
        setCollapsed((v) => !v);
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const label = collapsed ? "Abrir menu lateral" : "Recolher menu lateral";
  return (
    <button
      type="button"
      className={styles.logoButton}
      aria-controls={sidebarId}
      aria-expanded={!collapsed}
      aria-label={label}
      title={`${label} (${atalho})`}
      onClick={() => setCollapsed((v) => !v)}
    >
      <span className={`${styles.logoCrop} ${styles.logoMark}`}>
        <Image src="/logo.png" alt="" width={84} height={84} priority className={styles.mark} />
      </span>
      <svg
        className={styles.toggleIcon}
        viewBox="0 0 24 24"
        aria-hidden="true"
        focusable="false"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={collapsed ? "M4 5h16v14H4zM9 5v14M13 10l2 2-2 2" : "M4 5h16v14H4zM9 5v14M16 10l-2 2 2 2"} />
      </svg>
    </button>
  );
}
