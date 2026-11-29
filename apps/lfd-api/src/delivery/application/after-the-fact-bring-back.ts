import { Injectable } from "@nestjs/common";

import { DurablePublisher } from "../../platform/outbox/durable-publisher.js";
import { StaffAuthorDirectory } from "../../staff/directory/domain/staff-author-directory.js";
import { DeliveryOrdersBroughtBackFact } from "../channels/handover/index.js";
import type { DeliveryRound } from "../domain/entities/delivery-round.js";
import { StopDecision, type DecidedStop } from "../domain/entities/stop-decision.js";
import { StopDecisionRepository } from "../domain/ports/stop-decision.repository.js";
import type { ShipmentRef } from "../../production/channels/delivery/index.js";
import { deliveryAuthorOf } from "./delivery-author.js";

/** L'arrêt constaté rapporté, lu sous le verrou de sa tournée AVANT sa clôture. */
export interface BroughtBackAtDesk {
  readonly round: DeliveryRound;
  readonly stopId: string;
  readonly shipment: ShipmentRef;
  /** L'arrêt tel que la décision le voit : encore ouvert, la tournée peut-être rentrée. */
  readonly stop: DecidedStop;
  readonly staffUserId: string;
  readonly at: Date;
}

/**
 * **Ce que « rapportée, constatée après coup » écrit de plus que la clôture**
 * (`plan-pointage-avant-facture.md`, § 13.2, `brought_back`), dans l'unité de
 * travail de l'appelant, sous le verrou de la tournée :
 *
 * 1. la décision « rapporter » de l'arrêt — celle que la composition lit pour
 *    proposer la commande à replacer (`BroughtBackOrdersReader`), une seule
 *    source de vérité. La décision ouverte par un signalement est répondue ;
 *    sans signalement, elle naît prise. Source `adjustment`, auteur le staff
 *    du rattrapage ;
 * 2. le fait durable `delivery.orders_brought_back` : la garde revient au
 *    retrait, comme pour une commande rapportée par le commercial.
 */
@Injectable()
export class AfterTheFactBringBack {
  constructor(
    private readonly decisions: StopDecisionRepository,
    private readonly directory: StaffAuthorDirectory,
    private readonly durable: DurablePublisher,
  ) {}

  /** @throws {StopDecisionOnClosedStopError} @throws {StopDecisionStaleError} */
  async record(desk: BroughtBackAtDesk): Promise<void> {
    const author = await deliveryAuthorOf(this.directory, desk.staffUserId);
    const by = { staffUserId: author.staffUserId, name: author.name };
    const existing = await this.decisions.load(desk.stopId);
    const decision =
      existing ??
      StopDecision.broughtBackAfterTheFact(
        {
          stopId: desk.stopId,
          roundId: desk.round.id,
          orderId: desk.shipment.orderId,
          shipmentRank: desk.shipment.rank,
          serviceDay: desk.round.serviceDay,
        },
        by,
        desk.at,
      );
    if (existing !== null) {
      existing.bringBackAfterTheFact(desk.stop, by, desk.at);
    }
    await this.decisions.save(decision, desk.stop.label);
    await this.durable.publish(
      new DeliveryOrdersBroughtBackFact(desk.round.id, [desk.shipment], desk.at).durableFact(),
    );
  }
}
