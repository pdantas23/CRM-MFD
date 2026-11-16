import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSessaoComProfile } from "@/lib/auth/sessao";
import { EntregaForm, type EntregaPrefill } from "@/components/entregas/EntregaForm";
import { podeOperarEntregas } from "@/lib/auth/roles";
import { getContaAtiva } from "@/lib/accounts/contexto";
import { getContaComTokensPorId } from "@/lib/accounts/repo";
import { resolverVinculoPedido } from "@/lib/entregas/vinculo-pedido";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function paramString(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function paramUuid(value: string | string[] | undefined): string | undefined {
  const s = paramString(value);
  return s && UUID_RE.test(s) ? s : undefined;
}

export default async function NovaEntregaPage({
  searchParams,
}: {
  searchParams?: { [key: string]: string | string[] | undefined };
}) {
  const supabase = await createClient();

  const { profile } = await getSessaoComProfile();

  // Cadastro de entrega é exclusivo de admin/superadmin.
  const role = profile?.role;
  if (!podeOperarEntregas(role)) {
    redirect("/entregas");
  }

  // Pré-preenchimento opcional vindo da aba Pedidos (query params)
  const pedidoUuid = paramUuid(searchParams?.pedido_id);
  // Conta dona do pedido (mural multi-conta do entregador). Só vale se existir e
  // estiver ativa; senão segue a conta ativa.
  const contaParam = paramUuid(searchParams?.conta);
  const contaPedido = contaParam ? await getContaComTokensPorId(contaParam) : null;
  const contaPedidoId = contaPedido?.account.ativo ? contaPedido.account.id : undefined;

  // A partir do pedido: id_vhsys (para a API) e o ORÇAMENTO de origem, para a
  // entrega criada via card já nascer com o orçamento vinculado.
  const { pedidoIdVhsys, orcamentoNumero } = pedidoUuid
    ? await resolverVinculoPedido(supabase, pedidoUuid, contaPedidoId ?? (await getContaAtiva()).id)
    : { pedidoIdVhsys: undefined, orcamentoNumero: undefined };

  const prefill: EntregaPrefill = {
    nome_cliente: paramString(searchParams?.nome_cliente),
    cpf_cnpj: paramString(searchParams?.cpf_cnpj),
    numero_orcamento: paramString(searchParams?.numero_orcamento),
    bairro: paramString(searchParams?.bairro),
    endereco: paramString(searchParams?.endereco),
    pedido_id: pedidoUuid,
    pedido_id_vhsys: pedidoIdVhsys,
    orcamento_numero: orcamentoNumero,
    conta_id: contaPedidoId,
  };

  return (
    <div className="p-8">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-gray-900">Nova Entrega</h1>
        <p className="mt-1 text-sm text-gray-500">Preencha os dados abaixo para registrar uma entrega</p>
      </div>

      <div className="mx-auto max-w-3xl">
        <EntregaForm mode="create" prefill={prefill} />
      </div>
    </div>
  );
}
