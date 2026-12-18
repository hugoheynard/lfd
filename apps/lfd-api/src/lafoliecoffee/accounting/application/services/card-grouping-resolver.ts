import { Injectable } from "@nestjs/common";

import { BillingModeDatesReader } from "../../domain/ports/billing-mode-dates.reader.js";
import { CardGroupedOutcomeReader } from "../../domain/ports/card-grouped-invoice-outcomes.js";
import { InvoiceIssuersReader } from "../../domain/ports/invoice-issuers.reader.js";
import { PayerBillingModesReader } from "../../domain/ports/payer-billing-modes.reader.js";
import { PayerCardInvoicingReader } from "../../domain/ports/payer-card-invoicing.reader.js";
import { billedPayerOf } from "../../domain/services/billed-payer.js";
import { cardGroupedPeriodContaining } from "../../domain/services/card-grouping-timeline.js";
import type { CardInvoiceCandidate } from "../../domain/services/card-invoicing.js";
import { InvoicingCalendar } from "../../domain/services/invoicing-calendar.js";

/**
 * **La facture regroupée attend-elle cette commande ?**
 * (`plan-facture-carte-regroupee.md`, § 3.3, § 8.1) — la clôture de sa
 * période, ou `null` : elle a sa facture seule.
 *
 * La période est celle du payeur facturé (`billedPayerOf`) qui contient le
 * jour de SOLDE, chez l'unique entité émettrice ; le réglage est celui en
 * vigueur à son début (`cardGroupedPeriodContaining`, la même fonction que
 * l'émission de la clôture). Une issue rangée pour cette clôture — émise,
 * vide ou signalée — rend `null` : la commande qui n'y est pas reçoit sa
 * facture seule, et « Réessayer » marche de nouveau.
 *
 * Sans entité émettrice unique, `null` : la facture seule le signalera.
 */
@Injectable()
export class CardGroupingResolver {
  constructor(
    private readonly issuers: InvoiceIssuersReader,
    private readonly settings: PayerCardInvoicingReader,
    private readonly modeDates: BillingModeDatesReader,
    private readonly payerModes: PayerBillingModesReader,
    private readonly outcomes: CardGroupedOutcomeReader,
  ) {}

  async awaitedClosureOf(candidate: CardInvoiceCandidate): Promise<Date | null> {
    const { companyId, settledOn } = candidate;
    if (companyId === null || settledOn === null) {
      return null;
    }
    const [issuer, ...others] = await this.issuers.activeIssuers();
    if (issuer === undefined || others.length > 0) {
      return null;
    }
    const legalEntityId = issuer.legalEntityId;
    const payerCompanyId = billedPayerOf(
      { companyId, placedAt: candidate.placedAt, billedCompanyId: candidate.billedCompanyId },
      candidate.follows,
    );
    const entries = await this.settings.entriesOf(legalEntityId, payerCompanyId);
    if (entries.length === 0) {
      return null;
    }
    // Séquentiel, pas `readInvoicingCalendar` (`Promise.all`) : appelé sous
    // le verrou de la commande, les deux lectures partageraient le client de
    // la transaction, que `pg` file en silence.
    const modes = await this.modeDates.timelinesOf(legalEntityId);
    const calendar = InvoicingCalendar.of(modes, await this.payerModes.segmentsOf(legalEntityId));
    const period = cardGroupedPeriodContaining(entries, calendar, payerCompanyId, settledOn);
    if (period === null) {
      return null;
    }
    const outcome = await this.outcomes.outcomeOf({
      legalEntityId,
      payerCompanyId,
      periodClosesAt: period.closesAt,
    });
    return outcome === null ? period.closesAt : null;
  }
}
