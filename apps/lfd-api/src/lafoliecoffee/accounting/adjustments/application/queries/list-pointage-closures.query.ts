/**
 * **Les clôtures d'une entité dans une fenêtre** — la page « Clôtures » des
 * rattrapages (`plan-pointage-avant-facture.md`, § 17, § 27 et § 28).
 */
export class ListPointageClosuresQuery {
  constructor(
    readonly legalEntityId: string,
    /** `AAAA-MM-JJ` (Paris), compris. */
    readonly from: string,
    /** `AAAA-MM-JJ` (Paris), exclu. */
    readonly to: string,
  ) {}
}
