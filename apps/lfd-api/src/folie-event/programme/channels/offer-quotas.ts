/** Le quota d'offerts d'un événement, et la société qui le tient. */
export interface EventOfferQuota {
  readonly eventId: string;
  readonly legalEntityId: string;
  /** Le titre français, que l'équipe reconnaît, au journal. */
  readonly title: string;
  /** `null` : sans quota. */
  readonly offerQuota: number | null;
}

/**
 * **Le quota d'offerts d'un événement** (`plan-e2.md`, § 5.5) : déclarée et
 * tenue par le programme, lue par la billetterie pour le bilan des offerts.
 * Sans verrou : offrir lit le quota sous le verrou de l'événement, par
 * `OpenSessions`.
 */
export abstract class OfferQuotas {
  /** `null` : l'événement n'existe pas, ou n'est d'aucune de ces sociétés. */
  abstract of(eventId: string, legalEntityIds: readonly string[]): Promise<EventOfferQuota | null>;
}
