/**
 * **Les clôtures d'une entité dans une fenêtre** — la page « Clôtures » des
 * rattrapages (`le-pointage-et-les-rattrapages.md`).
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
