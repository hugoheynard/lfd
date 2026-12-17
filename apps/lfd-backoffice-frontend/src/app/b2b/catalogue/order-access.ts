import type { OrderAccess } from '@lfd/backoffice-contracts';

/** Les mots de « Qui peut le commander » (`plan-qui-peut-commander.md`, § 1). */
export const ORDER_ACCESS_LABELS: Readonly<Record<OrderAccess, string>> = {
  everyone: 'Tout le monde',
  selected_accounts: 'Certains clients',
  staff_only: 'Équipe seulement',
};

const ACCESSES: readonly OrderAccess[] = ['everyone', 'selected_accounts', 'staff_only'];

export const ORDER_ACCESS_CHOICES = ACCESSES.map((value) => ({
  value,
  label: ORDER_ACCESS_LABELS[value],
}));

/** La valeur d'un `fold-select` est une chaîne : on la ramène à l'accès. */
export function orderAccessOf(raw: string): OrderAccess | null {
  return ACCESSES.find((access) => access === raw) ?? null;
}

/** Ce que le choix va faire, dit avant de l'appliquer. */
export function accessChangeMessage(
  next: OrderAccess,
  current: OrderAccess,
  accounts: number | null,
): string {
  switch (next) {
    case 'everyone':
      return current === 'selected_accounts' && accounts !== null && accounts > 0
        ? `Toute la clientèle de l’article pourra le voir et le commander, et plus seulement ${counted(accounts)}.`
        : 'Toute la clientèle de l’article pourra le voir et le commander.';
    case 'selected_accounts':
      return accounts !== null && accounts > 0
        ? `Seuls les comptes déjà choisis (${String(accounts)}) le verront.`
        : 'Aucun client ne le verra tant qu’aucun compte n’est choisi.';
    case 'staff_only':
      return 'Aucun client ne le verra. L’équipe pourra le saisir pour un compte pro.';
  }
}

function counted(accounts: number): string {
  return accounts === 1 ? 'le compte choisi' : `les ${String(accounts)} comptes choisis`;
}
