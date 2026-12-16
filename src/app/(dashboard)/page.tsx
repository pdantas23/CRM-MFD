import { redirect } from "next/navigation";
import { getSessaoComProfile } from "@/lib/auth/sessao";
import { telaInicial } from "@/lib/auth/roles";

// A aba Dashboard foi removida (não tinha conteúdo). A raiz só leva cada papel
// à sua tela principal.
export default async function DashboardPage() {
  const { profile } = await getSessaoComProfile();

  redirect(telaInicial(profile?.role));
}
