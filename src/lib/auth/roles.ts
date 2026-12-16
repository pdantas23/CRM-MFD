// Helpers puros de role.
// NÃO marcar "use server" — util síncrono usado em server e client components.
//
// IMPORTANTE: `owner` é um acesso SEPARADO (gerenciamento das contas VHSYS no
// CRM) e NÃO um superusuário operacional — não herda admin/superadmin e não
// acessa pedidos/orçamentos/entregas. Ver ehOwner + área /gerenciamento.

/** True para admin OU superadmin (superadmin herda tudo de admin). */
export function ehAdmin(role: string | null | undefined): boolean {
  return role === "admin" || role === "superadmin";
}

/** True apenas para superadmin (gate da aba Configurações). */
export function ehSuperadmin(role: string | null | undefined): boolean {
  return role === "superadmin";
}

/** True apenas para owner (gate da área de gerenciamento de contas /gerenciamento). */
export function ehOwner(role: string | null | undefined): boolean {
  return role === "owner";
}

/**
 * True apenas para financeiro (responsável por aprovar pagamento dos pedidos).
 * NÃO herda admin e NÃO cadastra entregas — opera só a situação dos pedidos.
 */
export function ehFinanceiro(role: string | null | undefined): boolean {
  return role === "financeiro";
}

/**
 * True apenas para montador: vê SÓ os próprios serviços de montagem (aba
 * Montagens), sem valores cobrados do cliente. Não acessa as demais telas.
 */
export function ehMontador(role: string | null | undefined): boolean {
  return role === "montador";
}

/**
 * Opera ENTREGAS (cadastrar, editar, excluir, dar baixa, anexos): admin,
 * superadmin e entregador. Nos pedidos o entregador só vê/move a partir de
 * "pagamento aprovado".
 */
export function podeOperarEntregas(role: string | null | undefined): boolean {
  return ehAdmin(role) || role === "entregador";
}

/**
 * Tela inicial de cada papel: montador → Montagens, financeiro → Pedidos,
 * demais → Entregas. Login e seleção de conta vão direto para ela (passar pela
 * "/", que só redireciona, gerava erro de cliente no Next).
 */
export function telaInicial(role: string | null | undefined): string {
  if (ehMontador(role)) return "/montagens";
  if (ehFinanceiro(role)) return "/pedidos";
  return "/entregas";
}
