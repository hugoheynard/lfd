/** **Le calendrier du pointage d'un mois** — un statut par jour qui a des bons. */
export class ListPointageDaysQuery {
  constructor(
    readonly legalEntityId: string,
    /** `AAAA-MM`. */
    readonly month: string,
  ) {}
}
