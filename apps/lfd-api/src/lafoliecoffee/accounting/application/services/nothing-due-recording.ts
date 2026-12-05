import { Injectable } from "@nestjs/common";

import { Clock } from "../../../../platform/time/clock.js";
import { OrderCollection } from "../../domain/entities/order-collection.js";
import { OrderBillableAmountsReader } from "../../domain/ports/order-billable-amounts.reader.js";
import { OrderCollectionRepository } from "../../domain/ports/order-collection.repository.js";

/**
 * **Le bon à zéro reçoit sa ligne `nothing_due` à l'émission de sa facture**
 * (plan `plan-commandes-a-zero-et-offertes.md`, § 2.1) : un état, pas une
 * absence — chaque lecteur de `order_collection` lit alors « rien à régler »
 * au lieu d'interpréter l'absence de ligne comme « à prélever ».
 *
 * Le montant facturable est relu ici, dans la transaction de l'émission
 * (critère unique) ; chaque bon à zéro passe par l'agrégat — `nothingDue()`
 * sans ligne, `becomeNothingDue()` avec une ligne ouverte, rien s'il l'est
 * déjà. Jamais un `upsert` qui écraserait une ligne engagée : l'agrégat la
 * refuse (`OrderCollectionTransitionError`), et l'émission avec elle.
 */
@Injectable()
export class NothingDueRecording {
  constructor(
    private readonly amounts: OrderBillableAmountsReader,
    private readonly collections: OrderCollectionRepository,
    private readonly clock: Clock,
  ) {}

  /** Dans l'unité de travail de l'émission. */
  async record(orderIds: readonly string[]): Promise<void> {
    const amounts = await this.amounts.amountsOf(orderIds);
    const zero = orderIds.filter((orderId) => amounts.get(orderId) === 0);
    const at = this.clock.now();
    const changed: OrderCollection[] = [];
    for (const orderId of zero) {
      const existing = await this.collections.ofOrder(orderId);
      if (existing === null) {
        changed.push(OrderCollection.nothingDue(orderId, at));
      } else if (existing.becomeNothingDue(at)) {
        changed.push(existing);
      }
    }
    if (changed.length > 0) {
      await this.collections.saveAll(changed);
    }
  }
}
