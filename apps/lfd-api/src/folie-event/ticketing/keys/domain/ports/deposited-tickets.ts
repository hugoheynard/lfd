/**
 * **Les billets que désignent les QR déposés par la porte**
 * (`plan-cles-des-billets.md`, § 5). Distinct de `TicketSigner.verify` : la
 * personne est déjà entrée, donc le QR d'une clé retirée désigne encore son
 * billet. Sans cela, il ne serait pas marqué entré, et le QR réémis ferait
 * entrer quelqu'un d'autre. Refuser est le travail du téléphone, avant.
 */
export abstract class DepositedTickets {
  /**
   * Par QR reçu, son billet ; `null` pour une signature fausse, une clé
   * inconnue ou un jeton mal formé. Une clé inconnue fait relire la base avant
   * d'être jugée, au plus une fois toutes les dix secondes : à appeler hors
   * transaction.
   *
   * @throws {TicketingKeysMissingError} les clés n'ont pas pu être chargées.
   */
  abstract designatedBy(qrs: readonly string[]): Promise<ReadonlyMap<string, string | null>>;
}
