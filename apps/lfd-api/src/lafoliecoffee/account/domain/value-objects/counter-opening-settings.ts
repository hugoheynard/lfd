/**
 * **Ce que le comptoir peut ouvrir** (`plan-comptes-du-comptoir.md`, § 3.8) :
 * un compte au comptoir, un prospect. Tant que personne n'a rien réglé, les
 * deux sont ouverts : le droit de l'agent suffit.
 */
export interface CounterOpeningSettings {
  readonly counterAccountsEnabled: boolean;
  readonly prospectsEnabled: boolean;
  /** L'instant et l'auteur du dernier geste ; `null` tant qu'il n'y en a pas. */
  readonly updatedAt: Date | null;
  readonly updatedByStaffId: string | null;
}

export const DEFAULT_COUNTER_OPENING_SETTINGS: CounterOpeningSettings = {
  counterAccountsEnabled: true,
  prospectsEnabled: true,
  updatedAt: null,
  updatedByStaffId: null,
};

/** Le réglage tel qu'un geste le pose : toujours daté et signé. */
export interface PosedCounterOpeningSettings extends CounterOpeningSettings {
  readonly updatedAt: Date;
  readonly updatedByStaffId: string;
}
