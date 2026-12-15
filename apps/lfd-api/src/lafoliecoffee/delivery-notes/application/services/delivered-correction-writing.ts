import { Injectable } from "@nestjs/common";

import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Clock } from "../../../../platform/time/clock.js";
import { OrderOfferedValueRevaluation } from "../../../orders/domain/ports/order-offered-value-revaluation.js";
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
 * le verrou de la commande (`le-pointage-et-les-rattrapages.md`, « L'ordre,
 * dans une seule unité de travail », révisé par le § 34) :
 *
 * 1. la correction — l'ancienne, s'il y en a une, marquée remplacée d'abord ;
 * 2. le bon remis réécrit (`correctAfterHandover`) et ses parts de remise
 *    remplacées, AVANT que le dépôt ne fige sa version : la version figée
 *    porte les parts neuves ;
 * 3. le solde corrigé (`correctLocked`), qui lit la correction pour solder
 *    sur le bon, et lève sur une commande engagée ;
 * 4. pour une commande offerte ou interne, sa valeur offerte recomposée sur ce
 *    qui est parti — son bon reste à zéro, son solde aussi, et aucune ligne
 *    d'encaissement n'existe pour elle : rien d'argent ne s'écrit ;
 * 5. le fait au journal.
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
    private readonly offers: OrderOfferedValueRevaluation,
    private readonly events: DomainEventPublisher,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  async write(judged: JudgedCorrection, request: CorrectionWriteRequest): Promise<void> {
    await this.apply(judged, await this.record(judged, request), request);
  }

  /**
   * La première moitié : la correction écrite — l'ancienne, s'il y en a une,
   * marquée remplacée d'abord. Le remplacement d'un article (P7b) écrit son
   * complément entre les deux moitiés : le lien du complément nomme cette
   * correction, et le bon d'origine, figé ensuite, nomme le complément.
   */
  async record(
    judged: JudgedCorrection,
    request: CorrectionWriteRequest,
  ): Promise<RecordedCorrection> {
    const { order, departing, gestures } = judged;
    const live = await this.corrections.liveOf(order.orderId);
    const correction = DeliveredCorrection.record(
      {
        id: this.ids.next(),
        orderId: order.orderId,
        departing,
        gestures,
        reasonCode: request.reasonCode,
        reason: request.reason,
        recordedByStaffId: request.staffUserId,
        recordedAt: this.clock.now(),
        proposalId: request.proposalId,
      },
      live,
    );
    await this.corrections.save(correction, live);
    return { id: correction.id, replaced: live !== null };
  }

  /** La seconde moitié : le bon remis réécrit et ses parts, le solde corrigé, la valeur offerte, le fait. */
  async apply(
    judged: JudgedCorrection,
    recorded: RecordedCorrection,
    request: CorrectionWriteRequest,
  ): Promise<void> {
    const { order, note, departing, outcome } = judged;
    note.correctAfterHandover(outcome.source);
    await this.departures.rewriteAfterCorrection(note);
    await this.notes.save(note);
    await this.billing.correctLocked(order.orderId);
    if (outcome.offeredValue !== null) {
      await this.offers.revalue(order.orderId, outcome.offeredValue);
    }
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
        replaced: recorded.replaced,
      }),
    );
  }
}

/** Ce que l'écriture tient de la demande : qui a constaté, pour quelle proposition, et pourquoi. */
export type CorrectionWriteRequest = Pick<
  DeliveredCorrectionRequest,
  "reasonCode" | "reason" | "staffUserId" | "proposalId"
>;

/** La correction écrite : son identifiant, et si elle en remplace une vivante. */
export interface RecordedCorrection {
  readonly id: string;
  readonly replaced: boolean;
}
