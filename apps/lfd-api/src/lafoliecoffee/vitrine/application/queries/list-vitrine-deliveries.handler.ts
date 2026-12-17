import type { VitrineDeliveryView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { VitrineDeliveryReader } from "../../domain/ports/vitrine-delivery.reader.js";
import { ListVitrineDeliveriesQuery } from "./list-vitrine-deliveries.query.js";
import { VitrineSubscriberNotFoundError } from "../../domain/errors/vitrine-errors.js";
import { VitrineSubscriberRepository } from "../../domain/ports/vitrine-subscriber.repository.js";

/** Ce que l'écran montre : les cinquante derniers envois, assez pour lire une panne. */
export const VITRINE_JOURNAL_LIMIT = 50;

@QueryHandler(ListVitrineDeliveriesQuery)
export class ListVitrineDeliveriesHandler implements IQueryHandler<
  ListVitrineDeliveriesQuery,
  readonly VitrineDeliveryView[]
> {
  constructor(
    private readonly deliveries: VitrineDeliveryReader,
    private readonly subscribers: VitrineSubscriberRepository,
  ) {}

  async execute(query: ListVitrineDeliveriesQuery): Promise<readonly VitrineDeliveryView[]> {
    const deliveries = await this.deliveries.listForSubscriber(
      query.subscriberId,
      VITRINE_JOURNAL_LIMIT,
    );
    if (deliveries.length === 0 && (await this.subscribers.load(query.subscriberId)) === null) {
      throw new VitrineSubscriberNotFoundError(query.subscriberId);
    }
    return deliveries;
  }
}
