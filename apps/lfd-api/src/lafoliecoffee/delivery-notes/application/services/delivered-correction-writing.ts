import { Injectable } from "@nestjs/common";

import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Clock } from "../../../../platform/time/clock.js";
import { DeliveredCorrection } from "../../domain/entities/delivered-correction.js";
import { OrderDeliveredCorrectedEvent } from "../../domain/events/order-delivered-corrected.event.js";
import { DeliveredCorrectionRepository } from "../../domain/ports/delivered-correction.repository.js";
import type { DeliveredCorrectionRequest } from "../../domain/ports/delivered-correction.desk.js";
import { DeliveryNoteRepository } from "../../domain/ports/delivery-note.repository.js";
import type { JudgedCorrection } from "./delivered-correction-judge.js";
import { DeliveryNoteDepartureRecorder } from "./delivery-note-departure-recorder.js";
import { OrderBillingCloser } from "./order-billing-closer.js";

/**
 * **Les écritures du livré corrigé**, dans l'unité de travail du geste et sous
 * le verrou de la commande (`plan-pointage-avant-facture.md`, § 33, « L'ordre,
 * dans une seule unité de travail », révisé par le § 34) :
 *
 * 1. la correction — l'ancienne, s'il y en a une, marquée remplacée d'abord ;
 * 2. le bon remis réécrit (`correctAfterHandover`) et ses parts de remise
 *    remplacées, AVANT que le dépôt ne fige sa version : la version figée
 *    porte les parts neuves ;
 * 3. le solde corrigé (`correctLocked`), qui lit la correction pour solder
 *    sur le bon, et lève sur une commande engagée ;
 * 4. le fait au journal.
 *
 * Tout part ensemble, ou rien.
 */
@Injectable()
export class DeliveredCorrectionWriting {
  constructor(
    private readonly corrections: DeliveredCorrectionRepository,
    private readonly notes: DeliveryNoteRepository,
    private readonly departures: DeliveryNoteDepartureRecorder,
    private readonly billing: OrderBillingCloser,
    private readonly events: DomainEventPublisher,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  async write(judged: JudgedCorrection, request: DeliveredCorrectionRequest): Promise<void> {
    const { order, note, departing, outcome } = judged;
    const live = await this.corrections.liveOf(order.orderId);
    const correction = DeliveredCorrection.record(
      {
        id: this.ids.next(),
        orderId: order.orderId,
        departing,
        reasonCode: request.reasonCode,
        reason: request.reason,
        recordedByStaffId: request.staffUserId,
        recordedAt: this.clock.now(),
        proposalId: request.proposalId,
      },
      live,
    );
    await this.corrections.save(correction, live);
    note.correctAfterHandover(outcome.source);
    await this.departures.rewriteAfterCorrection(note);
    await this.notes.save(note);
    await this.billing.correctLocked(order.orderId);
    const { number, contentVersion } = note.toState();
    await this.events.publishTraced(
      new OrderDeliveredCorrectedEvent({
        orderId: order.orderId,
        orderNumber: order.orderNumber,
        proposalId: request.proposalId,
        noteNumber: number,
        contentVersion: contentVersion ?? 1,
        departing,
        billableBeforeCents: outcome.billableBeforeCents,
        billableAfterCents: outcome.billableAfterCents,
        reasonCode: request.reasonCode,
        reason: request.reason,
        replaced: live !== null,
      }),
    );
  }
}
