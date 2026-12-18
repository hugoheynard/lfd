import { Logger } from "@nestjs/common";
import { EventsHandler, type IEventHandler } from "@nestjs/cqrs";

import { BackgroundWork } from "../../../../platform/events/background-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { StaffNotifier } from "../../../../staff/notifications/domain/ports/staff-notifier.js";
import { CardGroupedInvoiceBlockedEvent } from "../../domain/events/card-invoicing.events.js";
import { periodLabelOf } from "../../domain/services/invoicing-closures.js";

/**
 * **« Facture regroupée non émise »** (`plan-facture-carte-regroupee.md`,
 * § 8.3) : la cloche du back-office, sans destinataire nommé, comme
 * `RingRefundNotCredited`. Une clé par payeur et par clôture : une émission
 * rejouée ne sonne pas deux fois. La trace opposable est au journal.
 */
@EventsHandler(CardGroupedInvoiceBlockedEvent)
export class RingCardGroupedInvoiceBlocked implements IEventHandler<CardGroupedInvoiceBlockedEvent> {
  private readonly logger = new Logger(RingCardGroupedInvoiceBlocked.name);

  constructor(
    private readonly notifier: StaffNotifier,
    private readonly clock: Clock,
    private readonly work: BackgroundWork,
  ) {}

  handle(event: CardGroupedInvoiceBlockedEvent): void {
    void this.work.track(this.run(event), "ring-card-grouped-invoice-blocked");
  }

  private async run(event: CardGroupedInvoiceBlockedEvent): Promise<void> {
    const closesAt = event.period.closesAt.toISOString();
    try {
      await this.notifier.notify([
        {
          kind: "payer.card_grouped_invoice_blocked",
          subject: `Facture regroupée non émise — ${event.payer.name}`,
          body: `Période ${periodLabelOf(event.period)}. ${event.message}`,
          link: `/comptes-clients/${event.payer.id}/facturation`,
          idempotencyKey: `notification:payer.card_grouped_invoice_blocked:${event.payer.id}:${closesAt}`,
          occurredAt: this.clock.now(),
        },
      ]);
    } catch (error) {
      this.logger.error(
        `Cloche « facture regroupée non émise » non émise (${event.payer.id})`,
        error,
      );
    }
  }
}
