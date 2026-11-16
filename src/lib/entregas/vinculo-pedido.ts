// Resolve, a partir de um PEDIDO, o que a entrega precisa para nascer vinculada:
// o id_vhsys do pedido (API VHSYS) e o NÚMERO do orçamento de origem — pela
// referência que o VHSYS grava no pedido ("ORC-{id}") ou pela obs
// ("Referência: Orçamento #N"). Usado pela página /entregas/nova e pelo modal
// de cadastro aberto a partir de Pedidos. Só servidor.

import type { createClient } from "@/lib/supabase/server";

type Supa = Awaited<ReturnType<typeof createClient>>;

export async function resolverVinculoPedido(
  supabase: Supa,
  pedidoUuid: string,
  /** Conta onde buscar o orçamento (dona do pedido). */
  contaId: string
): Promise<{ pedidoIdVhsys?: number; orcamentoNumero?: number }> {
  const { data: pedidoRow } = await supabase
    .from("vhsys_pedidos")
    .select("id_vhsys, obs, referencia")
    .eq("id", pedidoUuid)
    .single();
  const ped = pedidoRow as { id_vhsys: number; obs: string | null; referencia: string | null } | null;
  if (!ped) return {};

  const refMatch = ped.referencia?.match(/^ORC-(\d+)$/i);
  const obsMatch = ped.obs?.match(/or[çc]amento\s*#\s*(\d+)/i);
  let orcamentoNumero: number | undefined;
  if (refMatch) {
    // referencia guarda o id_vhsys do orçamento → buscar o número.
    const { data: orcRow } = await supabase
      .from("vhsys_orcamentos")
      .select("numero")
      .eq("conta_id", contaId)
      .eq("id_vhsys", Number(refMatch[1]))
      .maybeSingle();
    orcamentoNumero = (orcRow as { numero: number } | null)?.numero;
  } else if (obsMatch) {
    orcamentoNumero = Number(obsMatch[1]);
  }
  return { pedidoIdVhsys: ped.id_vhsys, orcamentoNumero };
}
