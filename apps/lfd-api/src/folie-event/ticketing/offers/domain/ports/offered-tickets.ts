/** Les billets offerts encore valides, ou entrés : tous, et ceux de cette personne de l'équipe. */
export interface HeldOffers {
  readonly total: number;
  readonly byStaff: number;
}

/**
 * **Les billets offerts d'un événement**, comptés sous un verrou
 * (`plan-e2.md`, § 5.5). Le verrou est consultatif, sur l'événement, pris dans
 * la transaction de l'appelant après l'événement lui-même : deux offres
 * simultanées passent l'une après l'autre, et la seconde compte les billets
 * que la première vient d'émettre. Une seule méthode, pour que l'ordre
 * « verrouiller, puis compter » ne puisse pas s'inverser.
 */
export abstract class OfferedTickets {
  /** Le mur : la société dans la requête. */
  abstract heldUnderLock(
    legalEntityId: string,
    eventId: string,
    staffUserId: string,
  ): Promise<HeldOffers>;
}
