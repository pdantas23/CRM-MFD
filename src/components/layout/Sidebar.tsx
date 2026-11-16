"use client";

import Image from "next/image";
import { useEffect, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Spinner } from "@/components/ui/Spinner";
import { ehSuperadmin } from "@/lib/auth/roles";
import type { Profile, Role } from "@/lib/types/database";
import { SeletorConta, type ContaOpcao } from "@/components/layout/SeletorConta";
import { MenuMobile } from "@/components/layout/MenuMobile";
import { SidebarToggle } from "@/components/layout/SidebarToggle";
import { SHELL_ID, SIDEBAR_ID } from "@/components/layout/sidebar-cookie";
import styles from "@/components/layout/sidebar.module.css";

interface SidebarProps {
  profile: Profile;
  /** Nome da empresa/conta ativa (vindo do VHSYS, cacheado em accounts). */
  nomeEmpresa: string;
  /** Contas que o usuário pode acessar (para o seletor de troca). */
  contas: ContaOpcao[];
  /** Slug da conta atualmente ativa. */
  slugAtivo: string;
  /** Barra recolhida (cookie lido no servidor). */
  initialCollapsed: boolean;
}

interface NavItem {
  href: string;
  label: string;
  icon: React.ReactNode;
  /** Se definido, item visível apenas para estes roles. */
  roles?: Role[];
  /** Seção da barra; sem seção = item fixo no pé (Configurações). */
  secao?: string;
}

const navItems: NavItem[] = [
  {
    href: "/entregas",
    secao: "Operação",
    label: "Entregas",
    // Financeiro tem acesso de LEITURA (não opera). Superadmin entra via "admin".
    roles: ["admin", "vendedor", "entregador", "financeiro"],
    icon: (
      <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
      </svg>
    ),
  },
  {
    href: "/pedidos",
    secao: "Operação",
    label: "Pedidos",
    roles: ["admin", "vendedor", "financeiro", "entregador"],
    icon: (
      <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
      </svg>
    ),
  },
  {
    href: "/orcamentos",
    secao: "Comercial",
    label: "Orçamentos",
    // Financeiro tem acesso de LEITURA (não emite/move).
    roles: ["admin", "vendedor", "financeiro"],
    icon: (
      <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
      </svg>
    ),
  },
  {
    href: "/fornecedores",
    secao: "Cadastros",
    label: "Fornecedores",
    // Superadmin entra via "admin" (lógica de filtro abaixo).
    roles: ["admin"],
    icon: (
      <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V8a2 2 0 00-2-2h-3V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14M9 21v-4a1 1 0 011-1h4a1 1 0 011 1v4M9 9h1m-1 4h1m4-4h1m-1 4h1M5 21h14" />
      </svg>
    ),
  },
  {
    href: "/produtos",
    secao: "Cadastros",
    label: "Produtos",
    roles: ["admin"],
    icon: (
      <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
      </svg>
    ),
  },
  {
    href: "/montagens",
    secao: "Operação",
    label: "Serviços",
    roles: ["admin", "financeiro", "montador"],
    icon: (
      <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11.42 15.17L17.25 21A2.652 2.652 0 0021 17.25l-5.877-5.877M11.42 15.17l2.496-3.03c.317-.384.74-.626 1.208-.766M11.42 15.17l-4.655 5.653a2.548 2.548 0 11-3.586-3.586l6.837-5.63m5.108-.233c.55-.164 1.163-.188 1.743-.14a4.5 4.5 0 004.486-6.336l-3.276 3.277a3.004 3.004 0 01-2.25-2.25l3.276-3.276a4.5 4.5 0 00-6.336 4.486c.091 1.076-.071 2.264-.904 2.95l-.102.085m-1.745 1.437L5.909 7.5H4.5L2.25 3.75l1.5-1.5L7.5 4.5v1.409l4.26 4.26m-1.745 1.437l1.745-1.437m6.615 8.206L15.75 15.75M4.867 19.125h.008v.008h-.008v-.008z" />
      </svg>
    ),
  },
  {
    href: "/calculadora",
    secao: "Comercial",
    label: "Calculadora",
    roles: ["admin", "vendedor"],
    icon: (
      <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 7h6m-6 4h.01M13 11h.01M9 15h.01M13 15h.01M7 3h10a2 2 0 012 2v14a2 2 0 01-2 2H7a2 2 0 01-2-2V5a2 2 0 012-2z" />
      </svg>
    ),
  },
  {
    href: "/configuracoes",
    label: "Configurações",
    roles: ["superadmin"],
    icon: (
      <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
      </svg>
    ),
  },
];

/** Primeira letra visível (avatar da conta e do usuário). */
function inicial(texto: string): string {
  return (texto.trim().charAt(0) || "?").toLocaleUpperCase("pt-BR");
}

/**
 * Barra lateral recolhível (computador) / gaveta (celular). O estado visual vem só de atributos
 * na raiz do shell (`data-collapsed`, `data-menu-open`), ligados por SidebarToggle e MenuMobile.
 */
export function Sidebar({ profile, nomeEmpresa, contas, slugAtivo, initialCollapsed }: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [isNavPending, startNavTransition] = useTransition();

  function navegar(href: string) {
    setPendingHref(href);
    startNavTransition(() => {
      router.push(href);
    });
  }

  // Limpa pendingHref quando a rota efetivamente muda
  useEffect(() => {
    setPendingHref(null);
  }, [pathname]);

  async function handleLogout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  const visiveis = navItems.filter(
    (item) =>
      !item.roles ||
      item.roles.includes(profile.role) ||
      (ehSuperadmin(profile.role) && item.roles.includes("admin"))
  );
  const secoes: { nome: string; itens: NavItem[] }[] = [];
  for (const item of visiveis) {
    if (!item.secao) continue;
    const secao = secoes.find((s) => s.nome === item.secao);
    if (secao) secao.itens.push(item);
    else secoes.push({ nome: item.secao, itens: [item] });
  }
  const rodape = visiveis.filter((item) => !item.secao);

  function renderItem(item: NavItem) {
    const isActive = pathname.startsWith(item.href);
    const isPendingThis = isNavPending && pendingHref === item.href;
    return (
      <button
        key={item.href}
        type="button"
        // Rotas do dashboard são force-dynamic — navega no clique;
        // useTransition + loading.tsx dão o feedback visual.
        onClick={() => navegar(item.href)}
        disabled={isNavPending}
        aria-current={isActive ? "page" : undefined}
        data-pending={isPendingThis ? "" : undefined}
        title={item.label}
        className={styles.navLink}
      >
        <span className={styles.navTile}>
          {isPendingThis ? <Spinner className="h-5 w-5 shrink-0" /> : item.icon}
        </span>
        <span className={styles.navLabel}>{item.label}</span>
      </button>
    );
  }

  return (
    <>
      {/* Barra superior (só no celular) */}
      <div className={styles.topbar}>
        <MenuMobile shellId={SHELL_ID} sidebarId={SIDEBAR_ID} />
        {/* Só o logo, centralizado na barra (o recorte tira a borda transparente do PNG). */}
        <span className={styles.topbarBrand} title={nomeEmpresa}>
          <span className={styles.logoCrop}>
            <Image src="/logo.png" alt="Modular" width={84} height={84} className={styles.mark} />
          </span>
        </span>
      </div>

      <aside id={SIDEBAR_ID} className={styles.sidebar} aria-label="Menu lateral">
        {/* Marca: só o logo, centralizado. No computador é o botão de recolher; na gaveta, só imagem. */}
        <div className={styles.brandRow}>
          <span className={styles.brandMarkStatic} aria-hidden="true">
            <span className={styles.logoCrop}>
              <Image src="/logo.png" alt="" width={84} height={84} className={styles.mark} />
            </span>
          </span>
          <SidebarToggle shellId={SHELL_ID} sidebarId={SIDEBAR_ID} initialCollapsed={initialCollapsed} />
        </div>

        <section className={styles.organization} aria-label="Conta ativa">
          <span className={styles.orgName} title={nomeEmpresa}>
            {slugAtivo.toUpperCase()}
          </span>
          {/* Entregador não troca de conta: Entregas e Pedidos já mostram KCM + SA juntas. */}
          {contas.length > 1 && profile.role !== "entregador" && (
            <div className={styles.switcher}>
              <SeletorConta contas={contas} slugAtivo={slugAtivo} />
            </div>
          )}
        </section>

        <nav className={styles.nav} aria-label="Principal">
          {secoes.map((secao) => (
            <div key={secao.nome} className={styles.navSection}>
              <p className={styles.navSectionLabel}>{secao.nome}</p>
              <ul>
                {secao.itens.map((item) => (
                  <li key={item.href}>{renderItem(item)}</li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        {rodape.length > 0 && (
          <nav className={styles.navFooter} aria-label="Configurações">
            {rodape.map(renderItem)}
          </nav>
        )}

        <div className={styles.userArea}>
          <span className={styles.userAvatar} aria-hidden="true" title={profile.nome}>
            {inicial(profile.nome)}
          </span>
          <div className={styles.userText}>
            <p className={styles.userName} title={profile.nome}>{profile.nome}</p>
            <p className={styles.userRole}>{profile.role}</p>
          </div>
          <button type="button" onClick={handleLogout} className={styles.logoutButton} title="Sair" aria-label="Sair">
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
            </svg>
          </button>
        </div>
      </aside>
    </>
  );
}
