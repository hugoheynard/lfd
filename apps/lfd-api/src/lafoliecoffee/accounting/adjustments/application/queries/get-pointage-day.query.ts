/** **Les bons reçus un jour**, sous les clôtures qui les prendront. */
export class GetPointageDayQuery {
  constructor(
    readonly legalEntityId: string,
    /** `AAAA-MM-JJ` (Paris). */
    readonly day: string,
  ) {}
}
