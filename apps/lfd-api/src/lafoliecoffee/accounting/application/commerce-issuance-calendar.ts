import { Injectable } from "@nestjs/common";

import { IssuanceCalendar } from "../../../invoicing/channels/calendar/index.js";
import { BillingModeDatesReader } from "../domain/ports/billing-mode-dates.reader.js";
import { InvoiceIssuersReader } from "../domain/ports/invoice-issuers.reader.js";
import { PayerBillingModesReader } from "../domain/ports/payer-billing-modes.reader.js";
import type { ClosureSequence } from "../domain/services/calendar-cycles.js";
import { InvoicingCalendar } from "../domain/services/invoicing-calendar.js";
import { issuanceForbiddenUntil } from "../domain/services/issuance-forbidden-window.js";
import { ModeDatesTimeline } from "../domain/services/mode-dates-timeline.js";
import { readInvoicingCalendar } from "./invoicing-calendar-support.js";

/**
 * **Le calendrier des émissions, tel que le commerce le connaît** — ce que
 * le bloc `invoicing` déclare (`invoicing/channels/calendar/`) et que la
 * conversion des pièces v1 lit avant d'écrire.
 *
 * Les clôtures réglées de CHAQUE entité émettrice en service (le calendrier
 * de la facture, `InvoicingCalendar`), et non celles d'une seule : une
 * émission de n'importe laquelle suffit à interdire. Sans entité en service,
 * le mensuel au 1er, comme le relevé. Une lecture qui échoue se lève :
 * l'appelant refuse alors la conversion.
 */
@Injectable()
export class CommerceIssuanceCalendar extends IssuanceCalendar {
  constructor(
    private readonly issuers: InvoiceIssuersReader,
    private readonly modeDates: BillingModeDatesReader,
    private readonly payerModes: PayerBillingModesReader,
  ) {
    super();
  }

  async forbiddenUntil(now: Date): Promise<Date | null> {
    return issuanceForbiddenUntil(now, await this.calendars());
  }

  private async calendars(): Promise<readonly ClosureSequence[]> {
    const active = await this.issuers.activeIssuers();
    if (active.length === 0) {
      return [InvoicingCalendar.following(ModeDatesTimeline.defaultOf("monthly"))];
    }
    const readers = { modeDates: this.modeDates, payerModes: this.payerModes };
    return Promise.all(
      active.map(({ legalEntityId }) => readInvoicingCalendar(readers, legalEntityId)),
    );
  }
}
