/** Un événement d'une société, son repère, et les tarifs qu'il vend aujourd'hui. */
export interface EventTicketTypeIds {
  readonly eventId: string;
  readonly legalEntityId: string;
  /** `EV-2026-0042` : le repère que l'équipe reconnaît, au journal. */
  readonly number: string;
  /** Les tarifs en service de l'événement, cachés compris, retirés exclus. */
  readonly ticketTypes: readonly EventTicketTypePrice[];
}

/**
 * Un tarif et le plus bas prix qu'il peut afficher : son prix de départ ou
 * une marche de son échelle, la plus basse ; et son plancher, que rien ne
 * franchit. Un code promo ne doit mener aucun payant à 0 € (`plan-e4.md`, § 13).
 */
export interface EventTicketTypePrice {
  readonly id: string;
  /** Le nom français, que l'équipe reconnaît. */
  readonly name: string;
  readonly lowestPriceCents: number;
  readonly floorCents: number | null;
}

/**
 * **Les tarifs d'un événement** (`plan-e4.md`, § 5.6) : déclarée et tenue par
 * le programme, lue par la billetterie quand l'équipe écrit un code promo —
 * un code ne vise que des tarifs de son événement. Sans verrou : un tarif
 * retiré ensuite garde son identifiant sur le code, et ne s'y vend plus.
 */
export abstract class EventTicketTypes {
  /** `null` : l'événement n'existe pas, ou n'est d'aucune de ces sociétés. */
  abstract of(
    eventId: string,
    legalEntityIds: readonly string[],
  ): Promise<EventTicketTypeIds | null>;
}
