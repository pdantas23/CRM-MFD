"use server";
// Leitura das entregas de UMA semana (seg–sáb) para a navegação do calendário,
// sem recarregar a página inteira. Mesma regra da página /entregas: o mural
// semanal mostra todas as entregas (client de serviço), para quem acessa a tela.

import { createAdminClient } from "@/lib/supabase/admin";
import { getSessaoComProfile } from "@/lib/auth/sessao";
import { ehMontador } from "@/lib/auth/roles";
import type { Entrega } from "@/lib/types/database";

const DATA_RE = /^\d{4}-\d{2}-\d{2}$/;

function somarDiasCivil(iso: string, dias: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + dias);
  return dt.toISOString().slice(0, 10);
}

export async function buscarEntregasSemana(
  inicioSemana: string
): Promise<{ ok: true; entregas: Entrega[] } | { ok: false; erro: string }> {
  if (typeof inicioSemana !== "string" || !DATA_RE.test(inicioSemana)) {
    return { ok: false, erro: "Data inválida." };
  }

  // Sessão com cache curto de processo: cliques seguidos não repetem o getUser.
  const { user, profile } = await getSessaoComProfile();
  if (!user || !profile) return { ok: false, erro: "Não autenticado." };
  if (ehMontador(profile.role)) return { ok: false, erro: "Permissão negada." };

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("entregas")
    .select("*")
    .gte("data", inicioSemana)
    .lte("data", somarDiasCivil(inicioSemana, 5))
    .order("data", { ascending: true })
    .order("ordem", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: true });

  if (error) return { ok: false, erro: "Falha ao carregar a semana." };
  return { ok: true, entregas: (data ?? []) as Entrega[] };
}
