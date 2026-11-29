import { Injectable } from "@nestjs/common";

import { DomainEventPublisher } from "../../../../../platform/events/domain-event-publisher.js";
import { Clock } from "../../../../../platform/time/clock.js";
import { OrderRepository } from "../../../domain/ports/order.repository.js";
import { SupplementLink } from "../../domain/entities/supplement-link.js";
import { SupplementHandoverNotWrittenError } from "../../domain/errors/delivered-supplement-errors.js";
import { OrderSupplementRecordedEvent } from "../../domain/events/order-supplement-recorded.event.js";
import type {
  DeliveredSupplementPlaced,
  DeliveredSupplementRequest,
} from "../../domain/ports/delivered-supplement.desk.js";
import { SupplementDeliveryNote } from "../../domain/ports/supplement-delivery-note.js";
import { SupplementLinks } from "../../domain/ports/supplement-links.js";
import type { SupplementOutcome } from "../../domain/services/supplement-outcome.js";
import type { JudgedOrigin } from "./delivered-supplement-judge.js";

/** Une remise que personne n'a scannée : déclarée par l'équipe, comme un retrait rattrapé. */
const DECLARED = "manual";

/** La sorte que ce geste écrit ; le remplacement (P7b) écrira `substitution`. */
const SUPPLEMENT = "supplement";

/**
 * **Les écritures du complément**, dans l'unité de travail du geste et sous le
 * verrou de la ligne `orders` de l'origine (`plan-pointage-avant-facture.md`,
 * § 35, « L'ordre de P7 », et § 36) :
 *
 * 1. la commande placée (`OrderRepository.place`), ses lignes et ses remises ;
 * 2. remise à l'instant et au jour de réception de l'origine
 *    (`markFulfilled`, dans le même `UPDATE`) — un « rien écrit » est une
 *    incohérence, et lève ;
 * 3. son bon né remis puis son solde, strictement
 *    (`SupplementDeliveryNote.handOverBorn`) : `settled_on` est le jour de
 *    réception, celui du solde de l'origine ;
 * 4. le lien à l'origine (`order_supplement`), que la base exige au COMMIT ;
 * 5. le fait `order.supplement_recorded`.
 *
 * Ni `commerce.order_placed` (e-mail, transfert, adresse), ni `order.fulfilled`
 * (points, croissance, colisage) : la marchandise est déjà partie avec son
 * origine. Tout part ensemble, ou rien.
 */
@Injectable()
export class DeliveredSupplementWriting {
  constructor(
    private readonly orders: OrderRepository,
    private readonly notes: SupplementDeliveryNote,
    private readonly links: SupplementLinks,
    private readonly events: DomainEventPublisher,
    private readonly clock: Clock,
  ) {}

  async write(
    judged: JudgedOrigin,
    outcome: SupplementOutcome,
    request: DeliveredSupplementRequest,
  ): Promise<DeliveredSupplementPlaced> {
    const placed = await this.orders.place(outcome.order);
    const handed = await this.orders.markFulfilled(
      placed.orderNumber,
      judged.handedOverAt,
      request.staffUserId,
      DECLARED,
      judged.receivedOn,
    );
    if (!handed) {
      throw new SupplementHandoverNotWrittenError(placed.orderNumber);
    }
    await this.notes.handOverBorn(placed.id);
    await this.links.add(
      SupplementLink.record({
        orderId: placed.id,
        originOrderId: judged.record.orderId,
        kind: SUPPLEMENT,
        proposalId: request.proposalId,
        recordedByStaffId: request.staffUserId,
        recordedAt: this.clock.now(),
        reasonCode: request.reasonCode,
        reason: request.reason,
      }),
    );
    await this.events.publishTraced(
      new OrderSupplementRecordedEvent({
        supplementOrderId: placed.id,
        supplementOrderNumber: placed.orderNumber,
        originOrderId: judged.record.orderId,
        originOrderNumber: judged.record.orderNumber,
        proposalId: request.proposalId,
        kind: SUPPLEMENT,
        receivedOn: judged.receivedOn,
        pricedAsOf: judged.record.placedAt,
        lines: outcome.lines.map(({ sku, quantity }) => ({ sku, quantity })),
        totalHtCents: outcome.seen.totalHtCents,
        totalCents: outcome.seen.totalCents,
        reasonCode: request.reasonCode,
        reason: request.reason,
      }),
    );
    return { supplementOrderId: placed.id, supplementOrderNumber: placed.orderNumber };
  }
}
