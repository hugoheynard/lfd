import { EventTicketTypes, type EventTicketTypeIds } from "../../../programme/channels/index.js";
import type { GuestDesk } from "../../shared/application/guest-desk.js";
import { PromoEventNotFoundError } from "../domain/promo-errors.js";

/** L'événement, s'il est d'une société que la personne gère, et ses tarifs. */
export interface ScopedPromoEvent {
  readonly event: EventTicketTypeIds;
  readonly legalEntityIds: readonly string[];
}

/**
 * Le mur entre sociétés des codes promo : l'événement se cherche dans les
 * sociétés de la personne, comme toute route de l'équipe.
 *
 * @throws {PromoEventNotFoundError} l'événement n'existe pas, ou est hors du mur.
 */
export async function scopedPromoEvent(
  desk: GuestDesk,
  events: EventTicketTypes,
  eventId: string,
  staffUserId: string,
): Promise<ScopedPromoEvent> {
  const { legalEntityIds } = await desk.scopeOf(staffUserId);
  const event = await events.of(eventId, legalEntityIds);
  if (event === null) {
    throw new PromoEventNotFoundError();
  }
  return { event, legalEntityIds };
}
