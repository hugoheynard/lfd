import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import {
  MonthlyInvoiceOutcomes,
  type MonthlyInvoiceOutcomeKey,
} from "../domain/ports/monthly-invoice-outcomes.js";
import { budgetCommitmentColumnsOf } from "../../../invoicing/invoice/domain/value-objects/invoice-budget-commitment.js";

/** Les deux valeurs de `invoice_monthly_outcome.outcome` (CHECK en base). */
export const ISSUED_OUTCOME = "issued";
export const BLOCKED_OUTCOME = "blocked";

/**
 * `invoice_monthly_outcome.mandate_id` n'est jamais NULL (il est dans la clé
 * primaire) : la chaîne vide dit « aucun mandat effectif » (E4b).
 */
export const NO_MANDATE_COLUMN = "";

export function mandateColumnOf(mandateId: string | null): string {
  return mandateId ?? NO_MANDATE_COLUMN;
}

export function mandateIdOfColumn(column: string): string | null {
  return column === NO_MANDATE_COLUMN ? null : column;
}

/**
 * L'issue par payeur, par mandat (E4b) et par engagement (P2), dans
 * `public.invoice_monthly_outcome`.
 *
 * 🔴 Le déclencheur `invoice_monthly_outcome_final` refuse de toucher une
 * issue `issued` : un refus n'écrase donc qu'un refus (`outcome = blocked`
 * dans le `where`), et une émission qui croiserait une autre émission du
 * même payeur échouerait avec sa transaction — numéro compris.
 */
@Injectable()
export class PrismaMonthlyInvoiceOutcomes extends MonthlyInvoiceOutcomes {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async recordIssued(key: MonthlyInvoiceOutcomeKey, invoiceId: string): Promise<void> {
    const columns = { ...this.columns(key), outcome: ISSUED_OUTCOME, invoiceId, message: null };
    await this.prisma.invoiceMonthlyOutcome.upsert({
      where: {
        legalEntityId_periodClosesAt_payerCompanyId_mandateId_budgetCommitmentNumber_budgetCommitmentServiceCode:
          this.id(key),
      },
      create: columns,
      update: columns,
    });
  }

  async recordBlocked(key: MonthlyInvoiceOutcomeKey, message: string): Promise<boolean> {
    const columns = { ...this.columns(key), outcome: BLOCKED_OUTCOME, invoiceId: null, message };
    const { count } = await this.prisma.invoiceMonthlyOutcome.createMany({
      data: [columns],
      skipDuplicates: true,
    });
    if (count > 0) {
      return true;
    }
    // Le même refus déjà rangé ne se réécrit pas, et une issue émise ne se
    // touche pas : rien n'a changé, l'émission rejouée ne le redit pas.
    const changed = await this.prisma.invoiceMonthlyOutcome.updateMany({
      where: { ...this.id(key), outcome: BLOCKED_OUTCOME, NOT: { message } },
      data: columns,
    });
    return changed.count > 0;
  }

  private id(key: MonthlyInvoiceOutcomeKey) {
    return {
      legalEntityId: key.legalEntityId,
      periodClosesAt: key.periodClosesAt,
      payerCompanyId: key.payerCompanyId,
      mandateId: mandateColumnOf(key.mandateId),
      ...budgetCommitmentColumnsOf(key.budgetCommitment),
    };
  }

  private columns(key: MonthlyInvoiceOutcomeKey) {
    return {
      ...this.id(key),
      periodStartsAt: key.periodStartsAt,
      payerName: key.payerName,
      mandateReference: key.mandateReference,
      unbillableOrders: [...key.unbillableOrders],
      recordedAt: key.at,
    };
  }
}
