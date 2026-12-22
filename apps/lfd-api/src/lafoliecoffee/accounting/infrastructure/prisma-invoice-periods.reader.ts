import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { BillingModeDatesReader } from "../domain/ports/billing-mode-dates.reader.js";
import { InvoicePeriodsReader } from "../domain/ports/invoice-periods.reader.js";
import { PayerBillingModesReader } from "../domain/ports/payer-billing-modes.reader.js";
import type { BillingCycle } from "../domain/services/billing-cycle.js";
import { InvoicingCalendar } from "../domain/services/invoicing-calendar.js";
import { previousClosureOf } from "../domain/services/invoicing-closures.js";
import { cardGroupedPeriodsOf, type CardGroupedIssuedRow } from "./card-grouped-invoice-periods.js";
import { modeTimelinesOf } from "./billing-mode.mapper.js";
import { MODE_DATES_SELECT } from "./prisma-billing-mode-dates.reader.js";

/**
 * La période de l'issue `issued` de la facture par période — une seule par
 * facture (`invoice_id` unique) : sa clôture et son début, RANGÉS à
 * l'émission depuis M4a (`period_starts_at`, la période du payeur).
 *
 * Repli pour une issue d'avant M4a (colonne NULL ; aucune en production au
 * 2026-10-12) : la clôture qui précède sous le mode MENSUEL de l'entité,
 * exact pour un payeur resté mensuel.
 *
 * La facture carte regroupée (`plan-facture-carte-regroupee.md`, § 8.3) a son
 * issue à elle, `card_grouped_invoice_outcome`, qui ne range que la clôture :
 * son début se relit sur le calendrier du payeur (`cardGroupedPeriodsOf`).
 */
@Injectable()
export class PrismaInvoicePeriodsReader extends InvoicePeriodsReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly modeDates: BillingModeDatesReader,
    private readonly payerModes: PayerBillingModesReader,
  ) {
    super();
  }

  async periodsOf(invoiceIds: readonly string[]): Promise<ReadonlyMap<string, BillingCycle>> {
    if (invoiceIds.length === 0) {
      return new Map();
    }
    const [monthly, grouped] = await Promise.all([
      this.monthlyPeriodsOf(invoiceIds),
      this.cardGroupedPeriodsOf(invoiceIds),
    ]);
    return new Map([...monthly, ...grouped]);
  }

  private async monthlyPeriodsOf(
    invoiceIds: readonly string[],
  ): Promise<ReadonlyMap<string, BillingCycle>> {
    const rows = await this.prisma.invoiceMonthlyOutcome.findMany({
      where: { invoiceId: { in: [...invoiceIds] } },
      select: { invoiceId: true, periodClosesAt: true, periodStartsAt: true, legalEntityId: true },
    });
    const monthlyOf = await this.monthlyFallbacks(
      rows.filter((row) => row.periodStartsAt === null).map((row) => row.legalEntityId),
    );
    return new Map(
      rows.flatMap((row) => {
        if (row.invoiceId === null) {
          return [];
        }
        const closesAt = row.periodClosesAt;
        const startsAt =
          row.periodStartsAt ??
          previousClosureOf(closesAt, modeTimelinesOf(monthlyOf(row.legalEntityId)).monthly);
        return [[row.invoiceId, { startsAt, closesAt }] as const];
      }),
    );
  }

  /** Les factures regroupées émises — une lecture, puis un calendrier par entité. */
  private async cardGroupedPeriodsOf(
    invoiceIds: readonly string[],
  ): Promise<ReadonlyMap<string, BillingCycle>> {
    const rows = await this.prisma.cardGroupedInvoiceOutcome.findMany({
      where: { invoiceId: { in: [...invoiceIds] }, outcome: "issued" },
      select: { invoiceId: true, legalEntityId: true, payerCompanyId: true, periodClosesAt: true },
    });
    const issued = rows.flatMap((row): CardGroupedIssuedRow[] =>
      row.invoiceId === null ? [] : [{ ...row, invoiceId: row.invoiceId }],
    );
    const calendars = new Map<string, InvoicingCalendar>();
    for (const legalEntityId of new Set(issued.map((row) => row.legalEntityId))) {
      const [modes, payers] = await Promise.all([
        this.modeDates.timelinesOf(legalEntityId),
        this.payerModes.segmentsOf(legalEntityId),
      ]);
      calendars.set(legalEntityId, InvoicingCalendar.of(modes, payers));
    }
    return cardGroupedPeriodsOf(issued, (legalEntityId) => calendars.get(legalEntityId));
  }

  /**
   * Les dates du mode mensuel des entités qui en ont besoin pour le repli —
   * une lecture pour tout le lot, aucune quand chaque ligne porte son début.
   */
  private async monthlyFallbacks(legalEntityIds: readonly string[]) {
    const rows =
      legalEntityIds.length === 0
        ? []
        : await this.prisma.billingModeDates.findMany({
            where: {
              legalEntityId: { in: [...new Set(legalEntityIds)] },
              mode: "monthly",
              cancelledAt: null,
            },
            select: { ...MODE_DATES_SELECT, legalEntityId: true },
          });
    return (legalEntityId: string) => rows.filter((row) => row.legalEntityId === legalEntityId);
  }
}
