import { staffPermission } from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import { StaffNotifier } from "../../../../staff/notifications/domain/ports/staff-notifier.js";
import { GuestDesk } from "../../shared/application/guest-desk.js";
import {
  CancellationRefundFailure,
  SET_ASIDE_AFTER_FAILURES,
} from "../domain/cancellation-refund-failure.js";
import { CancellationRefundFailureRepository } from "../domain/ports/cancellation-refund-failure.repository.js";
import type { DueCancellationRefund } from "../domain/ports/due-cancellation-refunds.reader.js";

const SET_ASIDE = "folie_event_cancellation.refund_set_aside";

/**
 * **Compter les échecs de l'exécuteur** (`plan-e5.md`, § 6.4 et § 12.6) :
 * dans sa propre transaction — celle de la commande vient d'être défaite —,
 * un échec de plus ; au cinquième, la commande sort du balayage et la cloche
 * sonne pour qui tient les remboursements, une fois par mise de côté.
 */
@Injectable()
export class CancellationRefundFailures {
  constructor(
    private readonly failures: CancellationRefundFailureRepository,
    private readonly desk: GuestDesk,
    private readonly notifier: StaffNotifier,
  ) {}

  async record(order: DueCancellationRefund, at: Date, error: string): Promise<void> {
    // Lu après la transaction : la cloche ne sonne que pour un échec écrit.
    const outcome = { setAside: false };
    await this.desk.write(async () => {
      const { eventCancellationId, purchaseId, legalEntityId, eventId } = order;
      const found = await this.failures.load(eventCancellationId, purchaseId, [legalEntityId]);
      const failure =
        found ??
        CancellationRefundFailure.first(
          { eventCancellationId, purchaseId, legalEntityId, eventId },
          at,
          error,
        );
      outcome.setAside = found === null ? failure.isSetAside : found.record(at, error);
      await this.failures.save(failure);
      return null;
    });
    if (outcome.setAside) {
      await this.ring(order, at);
    }
  }

  private async ring(order: DueCancellationRefund, at: Date): Promise<void> {
    const { eventCancellationId, purchaseId, eventId } = order;
    await this.notifier.notify([
      {
        kind: SET_ASIDE,
        subject: "Un remboursement d'une soirée annulée est mis de côté",
        body:
          `Le remboursement d'une commande a échoué ${String(SET_ASIDE_AFTER_FAILURES)} fois de suite : ` +
          "l'exécuteur ne la reprend plus. Ouvrez le suivi des remboursements pour lire le refus, " +
          "corrigez-le chez le prestataire ou remboursez à la main, puis relancez la commande.",
        link: `/folie-event/evenements/${eventId}`,
        idempotencyKey: `notification:${SET_ASIDE}:${eventCancellationId}:${purchaseId}:${at.toISOString()}`,
        occurredAt: at,
        audience: staffPermission("folie_event_refunds", "read"),
      },
    ]);
  }
}
