import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CompanyWalls, OfferQuotas } from "../../../programme/channels/index.js";
import { RefundsDueReader, type RefundDue } from "../domain/ports/refunds-due.reader.js";
import { RefundsEventNotFoundError } from "../domain/purchase-errors.js";
import type { FolieEventRefundDueView } from "./purchase.views.js";

export class ListRefundsDueQuery {
  constructor(
    readonly eventId: string,
    readonly staffUserId: string,
  ) {}
}

/**
 * **« À rembourser »** d'un événement (`plan-e4.md`, § 13, point 5) : les
 * commandes payées sans place, et celles dont un billet payé a été annulé —
 * l'argent est encaissé, rien ne le rend tout seul —, et le vendeur d'un billet
 * revendu tant que la revente ne l'a pas remboursé. Le mur entre
 * sociétés est celui du programme : l'événement se cherche dans les sociétés
 * de la personne, la liste se lit dans la sienne.
 */
@QueryHandler(ListRefundsDueQuery)
export class ListRefundsDueHandler implements IQueryHandler<
  ListRefundsDueQuery,
  readonly FolieEventRefundDueView[]
> {
  constructor(
    private readonly scopes: CompanyWalls,
    private readonly events: OfferQuotas,
    private readonly refunds: RefundsDueReader,
  ) {}

  /** @throws {RefundsEventNotFoundError} l'événement n'existe pas, ou est hors du mur. */
  async execute({
    eventId,
    staffUserId,
  }: ListRefundsDueQuery): Promise<readonly FolieEventRefundDueView[]> {
    const scope = await this.scopes.of(staffUserId);
    const event = await this.events.of(eventId, scope.legalEntityIds);
    if (event === null) {
      throw new RefundsEventNotFoundError();
    }
    const due = await this.refunds.ofEvent(event.eventId, event.legalEntityId);
    return due.flatMap(viewOf);
  }
}

function viewOf(due: RefundDue): readonly FolieEventRefundDueView[] {
  if (due.state !== "paid" && due.state !== "paid_unfulfilled") {
    return [];
  }
  return [{ ...due, state: due.state, paidAt: due.paidAt.toISOString() }];
}
