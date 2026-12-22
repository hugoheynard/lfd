/**
 * Créditer **tout de suite** les commandes définitives d'une fiche invité qui
 * vient de devenir un compte (
 * `documentation/comptabilite/fidelite/points-de-fidelite.md`,
 * § 4 ter : crédit immédiat, borné au titulaire). Le rattrapage de nuit reste le
 * filet si ce passage échoue. Rend le nombre de gains écrits.
 */
export class CreditClaimedGuestPointsCommand {
  constructor(readonly userId: string) {}
}
