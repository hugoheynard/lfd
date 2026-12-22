import type { FolieEventPromoCodeView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { EventTicketTypes } from "../../../programme/channels/index.js";
import { GuestDesk } from "../../shared/application/guest-desk.js";
import { PromoCodeReader } from "../domain/ports/promo-code.reader.js";
import { columnsOfDiscount } from "../domain/promo-discount.js";
import type { PromoCodeSnapshot } from "../domain/promo-code.js";
import { scopedPromoEvent } from "./promo-support.js";

export class ListPromoCodesQuery {
  constructor(
    readonly eventId: string,
    readonly staffUserId: string,
  ) {}
}

/**
 * **Les codes promo d'un événement** (`plan-e4.md`, § 5.6), archivés compris,
 * avec leurs utilisations et leur dépassement : ce qu'un paiement tardif a
 * repris au-delà du maximum se voit ici.
 */
@QueryHandler(ListPromoCodesQuery)
export class ListPromoCodesHandler implements IQueryHandler<
  ListPromoCodesQuery,
  readonly FolieEventPromoCodeView[]
> {
  constructor(
    private readonly desk: GuestDesk,
    private readonly events: EventTicketTypes,
    private readonly codes: PromoCodeReader,
  ) {}

  /** @throws {PromoEventNotFoundError} l'événement n'existe pas, ou est hors du mur. */
  async execute({
    eventId,
    staffUserId,
  }: ListPromoCodesQuery): Promise<readonly FolieEventPromoCodeView[]> {
    const { event } = await scopedPromoEvent(this.desk, this.events, eventId, staffUserId);
    const codes = await this.codes.ofEvent(event.eventId, event.legalEntityId);
    return codes.map(viewOf);
  }
}

function viewOf(code: PromoCodeSnapshot): FolieEventPromoCodeView {
  return {
    id: code.id,
    code: code.code,
    ...columnsOfDiscount(code.discount),
    ticketTypeIds: code.ticketTypeIds,
    maxUses: code.maxUses,
    used: code.used,
    overused: code.overused,
    validFrom: code.validFrom?.toISOString() ?? null,
    validUntil: code.validUntil?.toISOString() ?? null,
    createdAt: code.createdAt.toISOString(),
    archivedAt: code.archivedAt?.toISOString() ?? null,
  };
}
