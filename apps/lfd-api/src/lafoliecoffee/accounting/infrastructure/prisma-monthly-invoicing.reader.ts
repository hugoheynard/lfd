import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { MonthlyInvoicingReader } from "../domain/ports/monthly-invoicing.reader.js";
import type { BillingFollow } from "../domain/ports/statement-billing.reader.js";
import { invoiceGroupKey, type InvoiceableOrder } from "../domain/services/monthly-invoicing.js";
import type { CollectionFormName } from "../domain/value-objects/collection-form.js";
import { budgetCommitmentOf } from "../../../invoicing/channels/body/index.js";
import { readInvoicingBase } from "./invoicing-base.reading.js";
import type { ClosureStanding, SeparateOrder } from "../domain/services/separate-invoices.js";
import { invoicingProgress } from "./cycle-order-membership.js";
import { separateOrdersNamed } from "./separate-orders-named.js";
import {
  BLOCKED_OUTCOME,
  ISSUED_OUTCOME,
  mandateIdOfColumn,
  NO_SEPARATE_ORDER_COLUMN,
  separateOrderFieldOf,
} from "./prisma-monthly-invoice-outcomes.js";

/**
 * Ce que lit la facture du mois (E4). L'assiette est `readInvoicingBase`,
 * écrite une fois et partagée avec la vue par clôture et le pointage ; son
 * critère, `billableOrderWhere`, l'est avec le relevé et le lot.
 */
@Injectable()
export class PrismaMonthlyInvoicingReader extends MonthlyInvoicingReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async invoicingFloor(): Promise<Date | null> {
    const row = await this.prisma.invoicingFloor.findFirst({ where: { id: true } });
    return row?.floorAt ?? null;
  }

  async uninvoicedOrders(from: Date, to: Date): Promise<readonly InvoiceableOrder[]> {
    const base = await readInvoicingBase(this.prisma, from, to);
    return base.map((row) => row.order);
  }

  async billingFollowsOf(companyIds: readonly string[]): Promise<readonly BillingFollow[]> {
    const rows = await this.prisma.companyFollow.findMany({
      where: { companyId: { in: [...companyIds] }, aspect: "billing" },
      select: {
        companyId: true,
        parentId: true,
        validFrom: true,
        validTo: true,
        parent: { select: { raisonSociale: true } },
      },
    });
    return rows.map((row) => ({
      companyId: row.companyId,
      payerId: row.parentId,
      payerName: row.parent.raisonSociale,
      validFrom: row.validFrom,
      validTo: row.validTo,
    }));
  }

  async collectionFormsAt(
    companyIds: readonly string[],
    at: Date,
  ): Promise<ReadonlyMap<string, CollectionFormName>> {
    const rows = await this.prisma.companyCollectionForm.findMany({
      where: {
        companyId: { in: [...companyIds] },
        validFrom: { lte: at },
        OR: [{ validTo: null }, { validTo: { gt: at } }],
      },
      select: { companyId: true, form: true },
    });
    return new Map(rows.map((row) => [row.companyId, row.form]));
  }

  async companyNames(companyIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    const rows = await this.prisma.company.findMany({
      where: { id: { in: [...companyIds] } },
      select: { id: true, raisonSociale: true },
    });
    return new Map(rows.map((row) => [row.id, row.raisonSociale]));
  }

  async invoicedGroups(legalEntityId: string, periodClosesAt: Date): Promise<ReadonlySet<string>> {
    const rows = await this.prisma.invoiceMonthlyOutcome.findMany({
      where: { legalEntityId, periodClosesAt, outcome: ISSUED_OUTCOME },
      select: {
        payerCompanyId: true,
        mandateId: true,
        budgetCommitmentNumber: true,
        budgetCommitmentServiceCode: true,
        separateOrderId: true,
      },
    });
    return new Set(
      rows.map((row) =>
        invoiceGroupKey(
          row.payerCompanyId,
          mandateIdOfColumn(row.mandateId),
          budgetCommitmentOf(row.budgetCommitmentNumber, row.budgetCommitmentServiceCode),
          separateOrderFieldOf(row.separateOrderId).separateOrderId,
        ),
      ),
    );
  }

  separateOrdersOf(orderIds: readonly string[]): Promise<ReadonlyMap<string, SeparateOrder>> {
    return separateOrdersNamed(this.prisma, orderIds);
  }

  async closureStanding(legalEntityId: string, periodClosesAt: Date): Promise<ClosureStanding> {
    const [progress, blocked] = await Promise.all([
      invoicingProgress(this.prisma),
      this.prisma.invoiceMonthlyOutcome.findMany({
        where: {
          legalEntityId,
          periodClosesAt,
          outcome: BLOCKED_OUTCOME,
          separateOrderId: { not: NO_SEPARATE_ORDER_COLUMN },
        },
        select: { separateOrderId: true },
      }),
    ]);
    return {
      closesAt: periodClosesAt,
      lastRunClosure: progress.lastRunClosure,
      blockedSeparateOrders: new Set(blocked.map((row) => row.separateOrderId)),
    };
  }
}
