/** Un tarif visible, au moment de la lecture. */
export interface ResaleTypeOnSale {
  readonly ticketTypeId: string;
  /** Le prix de sa prochaine place. */
  readonly currentCents: number;
  readonly vatRatePercent: number | null;
}

/** Des billets en revente, à une séance et à un tarif. */
export interface ResaleTickets {
  readonly sessionId: string;
  readonly ticketTypeId: string;
  readonly count: number;
  /** Le prix du premier, celui qui part d'abord. */
  readonly priceCents: number;
}

/**
 * **Les billets en revente d'un événement** (`plan-e6.md`, § 6.3) : déclarée et
 * tenue par la billetterie, lue par le programme pour la page publique. Elle ne
 * rend que ce qu'une garde pourrait prendre maintenant ; quand les proposer reste
 * au programme, qui tient le réglage. Jamais le vendeur, ni l'annonce.
 */
export abstract class ResaleTicketsOnSale {
  abstract of(
    event: { readonly eventId: string; readonly legalEntityId: string },
    types: readonly ResaleTypeOnSale[],
  ): Promise<readonly ResaleTickets[]>;
}
