import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { EventLocks } from "../../../programme/channels/index.js";
import { GuestDesk } from "../../shared/application/guest-desk.js";
import { CancellationRefundFailureNotFoundError } from "../domain/event-cancellation-errors.js";
import { CancellationRefundFailureRepository } from "../domain/ports/cancellation-refund-failure.repository.js";

export class RetryCancellationRefundCommand {
  constructor(
    readonly eventCancellationId: string,
    readonly purchaseId: string,
    readonly staffUserId: string,
  ) {}
}

const RETRIED = "folie_event_purchase.cancellation_refund_retried";

/**
 * **Relancer une commande mise de côté** par l'exécuteur d'une soirée annulée
 * (`plan-e5.md`, § 6.4 et § 12.6), sous `folie_event_refunds` : après avoir
 * corrigé la cause chez le prestataire, la personne la remet au balayage, son
 * compte d'échecs à zéro. L'exécuteur la reprend au passage suivant. Rejouée
 * sur une commande déjà relancée, elle ne fait rien.
 */
@CommandHandler(RetryCancellationRefundCommand)
export class RetryCancellationRefundHandler implements ICommandHandler<
  RetryCancellationRefundCommand,
  void
> {
  constructor(
    private readonly desk: GuestDesk,
    private readonly events: EventLocks,
    private readonly failures: CancellationRefundFailureRepository,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws {CancellationRefundFailureNotFoundError} aucun échec pour cette commande, ou hors du mur.
   */
  async execute(command: RetryCancellationRefundCommand): Promise<void> {
    const { eventCancellationId, purchaseId, staffUserId } = command;
    const wall = await this.desk.scopeOf(staffUserId);
    const at = this.clock.now();
    await this.desk.write(async () => {
      const failure = await this.failures.load(
        eventCancellationId,
        purchaseId,
        wall.legalEntityIds,
      );
      if (failure === null) {
        throw new CancellationRefundFailureNotFoundError();
      }
      const { eventId, legalEntityId, failures } = failure.snapshot();
      if (!failure.retry(staffUserId, at)) {
        return null;
      }
      // Pour son repère seulement : aucun chemin ne verrouille un échec sous
      // l'événement en exclusif (vérifié le 2026-12-19) — l'ordre ne croise rien.
      const event = await this.events.share(eventId);
      await this.failures.save(failure);
      return {
        type: RETRIED,
        subjectType: "folie_event_purchase",
        subjectId: purchaseId,
        subjectLabel: event?.number ?? eventId,
        legalEntityId,
        details: { eventId, eventCancellationId, failures },
      };
    });
  }
}
