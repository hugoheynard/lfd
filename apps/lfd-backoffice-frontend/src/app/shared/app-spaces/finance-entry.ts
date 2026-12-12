import type { StaffPermission } from '@lfd/backoffice-contracts';

/**
 * Les droits qui ouvrent `/finance` — sa garde : ceux d'au moins une vue
 * Finance. `company_finance` ouvre les vues Finance seules, `b2b_accounting` le
 * récap et la fiche des factures, dont les routes sont partagées avec La Folie
 * Coffee, `manual_invoices` les factures libres.
 */
export const FINANCE_GATE: readonly StaffPermission[] = [
  'company_finance:read',
  'b2b_accounting:read',
  'manual_invoices:read',
];

/**
 * Où mène l'espace Finance : la **première vue Finance ouverte**, si la garde
 * de `/finance` est franchie ; sinon rien.
 *
 * Les vues arrivent déjà filtrées par leurs propres droits (`FINANCE_VIEWS`) :
 * atterrir sur la première, c'est ne jamais atterrir sur une vue qui
 * répondrait 403. Pure, pour se tester sans monter la racine.
 */
export function financeSpaceEntry(
  can: (permission: StaffPermission) => boolean,
  openViews: readonly { readonly link: string }[],
): string | null {
  const first = FINANCE_GATE.some(can) ? openViews[0] : undefined;
  return first?.link ?? null;
}
