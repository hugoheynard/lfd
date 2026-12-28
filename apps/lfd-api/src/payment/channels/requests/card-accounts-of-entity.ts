/**
 * **Les comptes de carte d'une société, prêts à encaisser**
 * (`documentation/folie-event/plan-e4.md`, § 6) — ceux qui lui sont
 * rattachés ET dont les trois secrets sont posés. Un compte rattaché mais pas
 * encore configuré n'y est pas : proposer un compte qui ne peut pas encaisser
 * ferait échouer le premier paiement.
 */
export abstract class CardAccountsOfEntity {
  /** Les noms des comptes, triés ; vide pour une société sans compte prêt ou inconnue. */
  abstract of(legalEntityId: string): Promise<readonly string[]>;
}
