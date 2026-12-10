import type { StaffPermission } from '@lfd/backoffice-contracts';

/**
 * Les droits qui ouvrent `/finance` — sa garde, l'un OU l'autre
 * (`plan-espace-lfd-et-espace-lfc.md`, § 2.10). `b2b_accounting` reste admis
 * tant que la bascule vers `company_finance` n'est pas faite à l'écran.
 */
export const FINANCE_GATE: readonly StaffPermission[] = [
  'company_finance:read',
  'b2b_accounting:read',
];

/**
 * Où mène l'espace Finance : la **première vue Finance ouverte**, si la garde
 * de `/finance` est franchie ; sinon l'Admin si elle est ouverte ; sinon rien.
 *
 * Les vues arrivent déjà filtrées par leurs propres droits (`FINANCE_VIEWS`) :
 * atterrir sur la première, c'est ne jamais atterrir sur une vue qui
 * répondrait 403. Pure, pour se tester sans monter la racine.
 */
export function financeSpaceEntry(
  can: (permission: StaffPermission) => boolean,
  openViews: readonly { readonly link: string }[],
  adminOpen: boolean,
): string | null {
  const first = FINANCE_GATE.some(can) ? openViews[0] : undefined;
  if (first !== undefined) {
    return first.link;
  }
  return adminOpen ? '/admin' : null;
}
