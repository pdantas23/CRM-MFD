"use server";
// Server Actions do sino de notificações (chamadas pelo componente client).
// Leitura via RLS (a policy já recorta por papel + conta); "marcar vistas"
// atualiza o marcador do próprio usuário via service role.

import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { COOKIE_CONTA } from "@/lib/accounts/contexto";
import { getContaPorSlug } from "@/lib/accounts/repo";

export interface NotificacaoItem {
  id: string;
  tipo: "pedido_emitido" | "pagamento_aprovado";
  pedidoNumero: number | null;
  nomeCliente: string | null;
  atorNome: string | null;
  createdAt: string;
}

interface NotificacaoRow {
  id: string;
  tipo: string;
  pedido_numero: number | null;
  nome_cliente: string | null;
  ator_nome: string | null;
  created_at: string;
}

/** Lista as notificações da conta ativa visíveis ao usuário + total não lidas. */
export async function listarNotificacoes(): Promise<{ itens: NotificacaoItem[]; naoLidas: number }> {
  const vazio = { itens: [], naoLidas: 0 };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return vazio;

  const slug = (await cookies()).get(COOKIE_CONTA)?.value;
  if (!slug) return vazio;

  // Conta e marcador "visto até" são independentes: em paralelo.
  const [conta, { data: perfil }] = await Promise.all([
    getContaPorSlug(slug),
    supabase.from("profiles").select("notificacoes_vistas_em").eq("id", user.id).maybeSingle(),
  ]);
  if (!conta) return vazio;
  const vistas = (perfil as { notificacoes_vistas_em: string | null } | null)?.notificacoes_vistas_em ?? null;

  // RLS já filtra por papel (roles_alvo) e conta; o .eq abaixo escopa à conta ativa.
  let contagem = supabase
    .from("notificacoes")
    .select("id", { count: "exact", head: true })
    .eq("conta_id", conta.id);
  if (vistas) contagem = contagem.gt("created_at", vistas);

  const [{ data }, { count }] = await Promise.all([
    supabase
      .from("notificacoes")
      .select("id, tipo, pedido_numero, nome_cliente, ator_nome, created_at")
      .eq("conta_id", conta.id)
      .order("created_at", { ascending: false })
      .limit(30),
    contagem,
  ]);

  const itens: NotificacaoItem[] = ((data ?? []) as NotificacaoRow[]).map((n) => ({
    id: n.id,
    tipo: n.tipo === "pagamento_aprovado" ? "pagamento_aprovado" : "pedido_emitido",
    pedidoNumero: n.pedido_numero,
    nomeCliente: n.nome_cliente,
    atorNome: n.ator_nome,
    createdAt: n.created_at,
  }));

  return { itens, naoLidas: count ?? 0 };
}

/** Marca todas as notificações como vistas (zera o badge) para o usuário atual. */
export async function marcarNotificacoesVistas(): Promise<void> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;
  const admin = createAdminClient();
  // "Visto até" = o maior entre agora (relógio do servidor da app) e a
  // notificação mais recente (relógio do banco). Sem isso, se o relógio do
  // servidor estiver atrás do banco, notificações já vistas seguem contando.
  const { data: ultima } = await admin
    .from("notificacoes")
    .select("created_at")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const agora = new Date();
  const ultimaIso = (ultima as { created_at: string } | null)?.created_at ?? null;
  // Usa o texto do banco como veio (precisão de microssegundos): convertê-lo
  // via Date truncaria para milissegundos e a própria notificação seguiria
  // "mais nova" que o marcador.
  const vistoAte =
    ultimaIso && new Date(ultimaIso) > agora ? ultimaIso : agora.toISOString();
  await admin
    .from("profiles")
    .update({ notificacoes_vistas_em: vistoAte })
    .eq("id", user.id);
}
