/**
 * Les saisies déjà reçues d'un inventaire (`plan-stock.md`, § 6). À lire sous
 * le verrou de l'inventaire ; la clé `(inventaire, saisie)` de la base tient
 * la même règle en dernier.
 */
export abstract class CountEntryLog {
  /** Celles de `entryIds` qui sont déjà écrites. */
  abstract known(countId: string, entryIds: readonly string[]): Promise<ReadonlySet<string>>;
}
