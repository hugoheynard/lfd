/**
 * **Les payeurs qui donnent leur engagement sur le devis de période** : une
 * commande à part n'y a pas sa propre facture, la marque n'y vaut rien. Par
 * lot, pour les listes ; `PayerCommitmentRequirements` lit un seul payeur, à la
 * passation. Déclaré par la commande, implémenté par le compte client, qui
 * possède la fiche Chorus Pro, avec la même lecture de la règle.
 */
export abstract class PeriodQuotePayersReader {
  /** Parmi ces sociétés, celles sur devis de période ; aucune lecture pour une liste vide. */
  abstract among(payerCompanyIds: readonly string[]): Promise<ReadonlySet<string>>;
}
