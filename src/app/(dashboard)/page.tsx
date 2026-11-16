import { redirect } from "next/navigation";
import { getSessaoComProfile } from "@/lib/auth/sessao";
import { ehFinanceiro, ehMontador } from "@/lib/auth/roles";

// A aba Dashboard foi removida (não tinha conteúdo). A raiz só leva cada papel
// à sua tela principal.
export default async function DashboardPage() {
  const { profile } = await getSessaoComProfile();

  // Montador só acompanha os próprios serviços.
  if (profile && ehMontador(profile.role)) redirect("/montagens");
  // Financeiro opera a tela de Pedidos (aprovação de pagamento).
  if (profile && ehFinanceiro(profile.role)) redirect("/pedidos");
  // Demais papéis (admin, superadmin, vendedor, entregador) caem em Entregas.
  redirect("/entregas");
}
