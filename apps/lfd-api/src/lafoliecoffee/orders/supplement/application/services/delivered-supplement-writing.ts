import type { SubstitutionReadPricing } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { DomainEventPublisher } from "../../../../../platform/events/domain-event-publisher.js";
import { Clock } from "../../../../../platform/time/clock.js";
import { OrderRepository } from "../../../domain/ports/order.repository.js";
import {
  SupplementLink,
  type SupplementSubstitution,
} from "../../domain/entities/supplement-link.js";
import { SupplementHandoverNotWrittenError } from "../../domain/errors/delivered-supplement-errors.js";
import { OrderSupplementRecordedEvent } from "../../domain/events/order-supplement-recorded.event.js";
import type {
  DeliveredSupplementPlaced,
  DeliveredSupplementRequest,
} from "../../domain/ports/delivered-supplement.desk.js";
import { SupplementDeliveryNote } from "../../domain/ports/supplement-delivery-note.js";
import { SupplementLinks } from "../../domain/ports/supplement-links.js";
import type { SupplementOutcome } from "../../domain/services/supplement-outcome.js";
import type { SupplementOriginFacts } from "../../domain/ports/delivered-supplement-placing.js";

/** Une remise que personne n'a scannée : déclarée par l'équipe, comme un retrait rattrapé. */
const DECLARED = "manual";

/**
 * **Les écritures du complément**, dans l'unité de travail du geste et sous le
 * verrou de la ligne `orders` de l'origine (`le-pointage-et-les-rattrapages.md`, « L'ordre de P7 », et § 36) :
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
 *
 * Un remplacement (§ 35, partie 7) écrit son lien JUSTE APRÈS la commande,
 * avant le bon né remis : la version figée de ce bon dit « En remplacement
 * de … », et elle se compose dans la transaction en lisant le lien.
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
    judged: SupplementOriginFacts,
    outcome: SupplementOutcome,
    request: SupplementWriteRequest,
    substitution?: CeilingSubstitution,
  ): Promise<DeliveredSupplementPlaced> {
    const placed = await this.orders.place(outcome.order);
    const link = this.linkOf(placed.id, judged, request, substitution);
    if (substitution !== undefined) {
      await this.links.add(link);
    }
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
    if (substitution === undefined) {
      await this.links.add(link);
    }
    await this.events.publishTraced(
      new OrderSupplementRecordedEvent({
        supplementOrderId: placed.id,
        supplementOrderNumber: placed.orderNumber,
        originOrderId: judged.record.orderId,
        originOrderNumber: judged.record.orderNumber,
        proposalId: request.proposalId,
        kind: link.state.kind,
        receivedOn: judged.receivedOn,
        pricedAsOf: judged.record.placedAt,
        lines: outcome.lines.map(({ sku, quantity }) => ({ sku, quantity })),
        totalHtCents: outcome.seen.totalHtCents,
        totalCents: outcome.seen.totalCents,
        reasonCode: request.reasonCode,
        reason: request.reason,
        substitution,
      }),
    );
    return { supplementOrderId: placed.id, supplementOrderNumber: placed.orderNumber };
  }

  /** Le lien, jugé par son agrégat avant toute écriture qui le suit. */
  private linkOf(
    orderId: string,
    judged: SupplementOriginFacts,
    request: SupplementWriteRequest,
    substitution: CeilingSubstitution | undefined,
  ): SupplementLink {
    return SupplementLink.record({
      orderId,
      originOrderId: judged.record.orderId,
      kind: substitution === undefined ? "supplement" : "substitution",
      proposalId: request.proposalId,
      recordedByStaffId: request.staffUserId,
      recordedAt: this.clock.now(),
      reasonCode: request.reasonCode,
      reason: request.reason,
      ...(substitution === undefined
        ? {}
        : {
            substitution: {
              replacedSku: substitution.replacedSku,
              replacedQuantity: substitution.replacedQuantity,
              replacedSaleUnit: substitution.replacedSaleUnit,
              correctionId: substitution.correctionId,
            },
          }),
    });
  }
}

/** Ce que l'écriture tient de la demande : qui a constaté, pour quelle proposition, et pourquoi. */
export type SupplementWriteRequest = Pick<
  DeliveredSupplementRequest,
  "staffUserId" | "proposalId" | "reasonCode" | "reason"
>;

/**
 * Un remplacement : ce qu'il remplace, la remise de plafond que le complément
 * porte (HT) et le prix choisi — que seul le fait garde.
 */
export type CeilingSubstitution = SupplementSubstitution & {
  readonly ceilingCents: number;
  readonly pricing: SubstitutionReadPricing;
};
