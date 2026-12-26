import { Injectable } from "@nestjs/common";

import { EntitiesInService } from "../../../legal-entities/channels/readings/entities-in-service.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { ExpectedInvoicePeriodReader } from "../../orders/domain/ports/expected-invoice-period.reader.js";
import { readInvoicingCalendar } from "../application/invoicing-calendar-support.js";
import { BillingModeDatesReader } from "../domain/ports/billing-mode-dates.reader.js";
import { BillingFollowsReader } from "../domain/ports/monthly-invoicing.reader.js";
import { PayerBillingModesReader } from "../domain/ports/payer-billing-modes.reader.js";
import { billedPayerOf } from "../domain/services/billed-payer.js";
import { expectedInvoicePeriodOf } from "../domain/services/expected-invoice-period.js";
import { periodLabelOf } from "../domain/services/invoicing-closures.js";
import { accountOrderWhere } from "./billable-order-criterion.js";
import { invoicingProgress } from "./cycle-order-membership.js";
import { AWAITING_QUOTE_STATE } from "./prisma-period-quote.repository.js";

/** `AAAA-MM-JJ`. */
const DAY_LENGTH = 10;

/** Ce qui range une commande soldée dans une période : qui l'a passée, qui la paie, son solde. */
interface SettledOrder {
  readonly companyId: string;
  readonly billedCompanyId: string | null;
  readonly placedAt: Date;
  readonly settledOn: string;
}

/**
 * La période de la facture qui prendra une commande : celle de son devis de
 * période en attente, sinon celle que la règle de la prévision désigne
 * (`expectedInvoicePeriodOf`) sur le calendrier de son payeur. Une prévision :
 * la comptabilité peut rejouer une clôture passée.
 */
@Injectable()
export class PrismaExpectedInvoicePeriodReader extends ExpectedInvoicePeriodReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly entities: EntitiesInService,
    private readonly modeDates: BillingModeDatesReader,
    private readonly payerModes: PayerBillingModesReader,
    private readonly follows: BillingFollowsReader,
  ) {
    super();
  }

  async periodLabelOf(orderId: string): Promise<string | null> {
    const row = await this.prisma.order.findFirst({
      where: { id: orderId, AND: [accountOrderWhere()] },
      select: { companyId: true, billedCompanyId: true, createdAt: true, settledOn: true },
    });
    if (row === null || row.companyId === null || row.settledOn === null) {
      return null;
    }
    const quoted = await this.prisma.periodQuoteOrder.findFirst({
      where: { orderId, quoteState: AWAITING_QUOTE_STATE },
      select: { quote: { select: { periodStartsAt: true, periodClosesAt: true } } },
    });
    if (quoted !== null) {
      const { periodStartsAt: startsAt, periodClosesAt: closesAt } = quoted.quote;
      return periodLabelOf({ startsAt, closesAt });
    }
    return this.forecastOf({
      companyId: row.companyId,
      billedCompanyId: row.billedCompanyId,
      placedAt: row.createdAt,
      // `@db.Date` : minuit UTC, dont la date ISO EST le jour de Paris.
      settledOn: row.settledOn.toISOString().slice(0, DAY_LENGTH),
    });
  }

  private async forecastOf(order: SettledOrder): Promise<string | null> {
    const [entity, ...others] = await this.entities.list();
    if (entity === undefined || others.length > 0) {
      // Aucune entité désignée : l'émission elle-même n'en choisirait pas une.
      return null;
    }
    const [follows, calendar, progress] = await Promise.all([
      this.follows.billingFollowsOf([order.companyId]),
      readInvoicingCalendar({ modeDates: this.modeDates, payerModes: this.payerModes }, entity.id),
      invoicingProgress(this.prisma),
    ]);
    const payerId = billedPayerOf(order, follows);
    const period = expectedInvoicePeriodOf(order.settledOn, payerId, calendar, progress);
    return period === null ? null : periodLabelOf(period);
  }
}
