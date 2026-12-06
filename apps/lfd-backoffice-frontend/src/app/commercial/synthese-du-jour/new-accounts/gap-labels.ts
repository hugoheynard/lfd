import type { NewAccountGap } from '@lfd/backoffice-contracts';

/** Le mot de chaque manque, tel que le commercial le règle. Exhaustif. */
export const GAP_LABELS: Readonly<Record<NewAccountGap, string>> = {
  not_activated: 'Pas activé',
  no_login: 'Client jamais connecté',
  no_delivery: 'Ni adresse ni retrait',
  debit_not_ready: 'Prélèvement pas prêt',
  no_mercuriale: 'Pas de mercuriale',
};
