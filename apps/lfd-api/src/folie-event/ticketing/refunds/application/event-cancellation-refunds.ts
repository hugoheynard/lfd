import { staffPermission } from "@lfd/backoffice-contracts";
import { Injectable, Logger } from "@nestjs/common";

import { StaffNotifier } from "../../../../staff/notifications/domain/ports/staff-notifier.js";
import { GuestDesk } from "../../shared/application/guest-desk.js";
import {
  DueCancellationRefundsReader,
  type DueCancellationRefund,
} from "../domain/ports/due-cancellation-refunds.reader.js";
import { CancellationRefundFailures } from "./cancellation-refund-failures.js";
import { PurchaseRefunds } from "./purchase-refunds.js";
import { refundFactOf } from "./refund-facts.js";

/** Une tranche par passage : le cron repasse dans cinq minutes, une transaction par commande. */
export const CANCELLATION_REFUND_BATCH = 100;

/** Une heure sans commande remboursée : l'exécuteur est arrêté, quelqu'un doit regarder. */
const STALL_MS = 60 * 60 * 1000;

const STALLED = "folie_event_cancellation.stalled";

export interface EventCancellationRefundsReport {
  readonly refunded: number;
  /** Les commandes refusées ce passage : reprises au suivant, journalisées. */
  readonly failed: number;
}

/**
 * **L'exécuteur des annulations de soirées** (`plan-e5.md`, § 6.4) : il prend
 * les commandes payées d'une soirée annulée qui ont encore un billet à rendre
 * et pas de décision pour cette annulation, par tranches, dans l'ordre de leur
 * identifiant, et rembourse chacune dans sa propre transaction (verrous du
 * § 6.0, billets annulés, demande à `payment`, décision, fait au journal).
 *
 * Idempotent par (annulation, commande) : une commande reprise après un
 * processus mort n'est pas remboursée deux fois, l'unicité
 * `refund_decision_once_per_cancellation` le tient en base. Une commande
 * refusée (par `payment`, un billet qui change) n'arrête pas les autres : elle
 * est journalisée, son échec compté, et reprise au passage suivant — jusqu'au
 * cinquième échec, qui la met de côté (`CancellationRefundFailures`). Si une
 * annulation n'a pas avancé depuis une heure, la cloche sonne pour qui tient
 * les remboursements.
 */
@Injectable()
export class EventCancellationRefunds {
  private readonly logger = new Logger(EventCancellationRefunds.name);

  constructor(
    private readonly due: DueCancellationRefundsReader,
    private readonly refunds: PurchaseRefunds,
    private readonly desk: GuestDesk,
    private readonly notifier: StaffNotifier,
    private readonly failures: CancellationRefundFailures,
  ) {}

  async run(at: Date): Promise<EventCancellationRefundsReport> {
    const due = await this.due.next(CANCELLATION_REFUND_BATCH);
    const progressed = new Set<string>();
    let failed = 0;
    for (const order of due) {
      if (await this.refundOne(order, at)) {
        progressed.add(order.eventCancellationId);
      } else {
        failed += 1;
      }
    }
    await this.ringIfStalled(
      due.filter(({ eventCancellationId }) => !progressed.has(eventCancellationId)),
      at,
    );
    return { refunded: due.length - failed, failed };
  }

  private async refundOne(order: DueCancellationRefund, at: Date): Promise<boolean> {
    const { purchaseId, eventCancellationId, decidedBy } = order;
    try {
      await this.desk.write(async () => {
        const made = await this.refunds.refundForCancellation({
          purchaseId,
          eventCancellationId,
          decidedBy,
          at,
        });
        return made === null ? null : refundFactOf(made);
      });
      return true;
    } catch (error: unknown) {
      // Une commande refusée n'arrête pas la tranche : elle reste due, reprise au passage suivant.
      this.logger.error(
        `Annulation ${eventCancellationId} : la commande ${purchaseId} n'a pas été remboursée.`,
        error,
      );
      await this.failures.record(order, at, error instanceof Error ? error.message : String(error));
      return false;
    }
  }

  /** Une notification par annulation et par arrêt : la clé porte l'heure du dernier progrès. */
  private async ringIfStalled(stuck: readonly DueCancellationRefund[], at: Date): Promise<void> {
    const byCancellation = new Map(stuck.map((order) => [order.eventCancellationId, order]));
    const notices = [...byCancellation.values()]
      .filter(({ progressedAt }) => at.getTime() - progressedAt.getTime() >= STALL_MS)
      .map(({ eventCancellationId, eventId, progressedAt }) => ({
        kind: STALLED,
        subject: "Remboursements d'une soirée annulée à l'arrêt",
        body:
          "Aucune commande de cette soirée annulée n'a été remboursée depuis plus d'une heure : " +
          "ouvrez le suivi des remboursements, et relancez chez le prestataire ce qui est arrêté.",
        link: `/folie-event/evenements/${eventId}`,
        idempotencyKey: `notification:${STALLED}:${eventCancellationId}:${progressedAt.toISOString()}`,
        occurredAt: at,
        audience: staffPermission("folie_event_refunds", "read"),
      }));
    if (notices.length > 0) {
      await this.notifier.notify(notices);
    }
  }
}
