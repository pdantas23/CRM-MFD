import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSessaoComProfile } from "@/lib/auth/sessao";
import { Sidebar } from "@/components/layout/Sidebar";
import { SHELL_ID, SIDEBAR_COOKIE } from "@/components/layout/sidebar-cookie";
import styles from "@/components/layout/sidebar.module.css";
import { iniciarRequest, medir, emitirLog } from "@/lib/perf/boot";
import { getContaAtiva, contasDoUsuario } from "@/lib/accounts/contexto";
import { deriveScale } from "@/lib/theme/cor";
import { ehAdmin, ehOwner } from "@/lib/auth/roles";
import { NotificacoesBell } from "@/components/notificacoes/NotificacoesBell";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const perfCtx = iniciarRequest();
  const [{ user, profile }, msSessao] = await medir(() => getSessaoComProfile());
  emitirLog(perfCtx, { getSessaoComProfile: msSessao }, { source: "layout" });

  if (!user) {
    redirect("/login");
  }

  if (!profile) {
    // Perfil ausente: faz logout no servidor para limpar a sessão
    // e evitar loop de redirect com o middleware. Cliente criado só neste
    // ramo de erro (caminho raro) — o fluxo normal não cria client aqui.
    const supabase = await createClient();
    await supabase.auth.signOut();
    redirect("/login");
  }

  // Owner não opera contas — pertence à área de gerenciamento.
  if (ehOwner(profile.role)) {
    redirect("/gerenciamento");
  }

  // Conta ativa (nome na sidebar + cor do tema) e contas disponíveis para o
  // seletor de troca (só renderiza se > 1): independentes, buscadas em paralelo.
  const [conta, contasUsuario] = await Promise.all([getContaAtiva(), contasDoUsuario(user.id)]);
  const nomeEmpresa = conta.nomeEmpresa ?? process.env.APP_NAME ?? "Modular";
  const cssVars = deriveScale(conta.themeColor) as React.CSSProperties;
  const contas = contasUsuario.map((c) => ({
    id: c.id,
    slug: c.slug,
    nomeEmpresa: c.nomeEmpresa,
    themeColor: c.themeColor,
  }));

  // Barra recolhida: lida do cookie no servidor para já renderizar no estado certo (sem piscar).
  const collapsed = cookies().get(SIDEBAR_COOKIE)?.value === "collapsed";

  return (
    <div
      id={SHELL_ID}
      className={`${styles.app} bg-gray-50`}
      style={cssVars}
      data-collapsed={collapsed ? "" : undefined}
    >
      <a className={styles.skipLink} href="#conteudo">
        Ir para o conteúdo
      </a>
      <Sidebar
        profile={profile}
        nomeEmpresa={nomeEmpresa}
        contas={contas}
        slugAtivo={conta.slug}
        initialCollapsed={collapsed}
      />
      <main id="conteudo" tabIndex={-1} className={styles.content}>
        {children}
      </main>

      {/* Sino de notificações: só papéis que recebem avisos (admin/superadmin
          para pagamento aprovado; financeiro/superadmin para pedido emitido). */}
      {(ehAdmin(profile.role) || profile.role === "financeiro") && <NotificacoesBell />}
    </div>
  );
}
