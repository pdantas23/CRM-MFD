// Selo colorido da situação do pedido (cor por etapa, igual entre KCM e SA).
/**
 * Cor por ETAPA do pedido (casada pelo nome, igual entre KCM e SA):
 * aguardando = cinza, pagamento parcial = âmbar, pagamento aprovado = azul,
 * em separação = violeta, entrega parcial = laranja, entregue = verde,
 * cancelado = vermelho.
 */
export function corSituacao(nome: string): string {
  const n = nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (/cancel/.test(n)) return "border-red-200 bg-red-50 text-red-700";
  if (/entregue/.test(n)) return "border-emerald-200 bg-emerald-50 text-emerald-700";
  if (/entrega\s*parcial/.test(n)) return "border-orange-200 bg-orange-50 text-orange-700";
  if (/separa/.test(n)) return "border-violet-200 bg-violet-50 text-violet-700";
  if (/pagamento\s*aprovado/.test(n)) return "border-blue-200 bg-blue-50 text-blue-700";
  if (/pagamento\s*parcial/.test(n)) return "border-amber-200 bg-amber-50 text-amber-700";
  return "border-gray-200 bg-gray-100 text-gray-700";
}

export function BadgeSituacao({ nome }: { nome: string }) {
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium ${corSituacao(nome)}`}
    >
      {nome}
    </span>
  );
}
