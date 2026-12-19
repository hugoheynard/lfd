import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CompanyWalls, OfferQuotas } from "../../../programme/channels/index.js";
import { RefundsEventNotFoundError } from "../../purchase/domain/purchase-errors.js";
import { CancellationPreviewReader } from "../domain/ports/cancellation-preview.reader.js";
import type { FolieEventCancellationPreviewView } from "./cancellation.views.js";

export class PreviewEventCancellationQuery {
  constructor(
    readonly eventId: string,
    readonly staffUserId: string,
  ) {}
}

/**
 * **Avant d'annuler une soirée payante** (`plan-e5.md`, § 6.4) : combien de
 * commandes, de billets et quel montant « Valider » rendra, et ce qui reste à
 * part — billets entrés, commandes payées sans place. La validation relit le
 * même compte sous le verrou de l'événement.
 */
@QueryHandler(PreviewEventCancellationQuery)
export class PreviewEventCancellationHandler implements IQueryHandler<
  PreviewEventCancellationQuery,
  FolieEventCancellationPreviewView
> {
  constructor(
    private readonly walls: CompanyWalls,
    private readonly events: OfferQuotas,
    private readonly previews: CancellationPreviewReader,
  ) {}

  /** @throws {RefundsEventNotFoundError} l'événement n'existe pas, ou est hors du mur. */
  async execute({
    eventId,
    staffUserId,
  }: PreviewEventCancellationQuery): Promise<FolieEventCancellationPreviewView> {
    const wall = await this.walls.of(staffUserId);
    const event = await this.events.of(eventId, wall.legalEntityIds);
    if (event === null) {
      throw new RefundsEventNotFoundError();
    }
    return this.previews.ofEvent(event.eventId, event.legalEntityId);
  }
}
