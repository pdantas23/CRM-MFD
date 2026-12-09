// PRÉVIA DE DESENVOLVIMENTO — não existe em produção (404). Mostra o cadastro de
// entrega parcial com um pedido fictício, sem tocar no banco nem no VHSYS.
import { notFound } from "next/navigation";
import { EntregaForm } from "@/components/entregas/EntregaForm";
import type { SaldoItem } from "@/lib/entregas/saldo-itens";

const SALDO_FICTICIO: SaldoItem[] = [
  { id_ped_produto: 1, id_produto: null, descricao: "PLACA ST 1,20 X 1,80 12,5MM", pedido: 50, entregue: 10, agendado: 15, restante: 25 },
  { id_ped_produto: 2, id_produto: null, descricao: "PERFIL T CLIC 3125MM BRANCO", pedido: 55, entregue: 0, agendado: 0, restante: 55 },
  { id_ped_produto: 3, id_produto: null, descricao: "PARAF FL CHIPBOARD 4,5x45MM", pedido: 200, entregue: 0, agendado: 200, restante: 0 },
];

export default function PreviaEntregaParcial() {
  if (process.env.NODE_ENV !== "development") notFound();
  return (
    <div className="p-4 sm:p-6 lg:p-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Prévia: entrega parcial</h1>
        <p className="mt-1 text-sm text-gray-500">
          Pedido fictício (orçamento 9999). Só em desenvolvimento — nada é gravado.
        </p>
      </div>
      <div className="mx-auto max-w-3xl">
        <EntregaForm
          mode="create"
          prefill={{ nome_cliente: "CLIENTE TESTE LTDA", cpf_cnpj: "00000000000191", bairro: "Centro", endereco: "Rua Exemplo, 100", numero_orcamento: "9999" }}
          demo={{ numeroOrcamento: 9999, saldo: SALDO_FICTICIO }}
        />
      </div>
    </div>
  );
}
