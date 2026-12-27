import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import {
  MonthlyInvoiceOutcomes,
  type MonthlyInvoiceOutcomeKey,
} from "../domain/ports/monthly-invoice-outcomes.js";
import { budgetCommitmentColumnsOf } from "../../../invoicing/channels/body/index.js";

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

/** `separate_order_id`, dans la clé aussi : la chaîne vide dit « la facture habituelle ». */
export const NO_SEPARATE_ORDER_COLUMN = "";

/** Le champ `separateOrderId` d'une issue relue, absent pour la facture habituelle. */
export function separateOrderFieldOf(column: string): { readonly separateOrderId?: string } {
  return column === NO_SEPARATE_ORDER_COLUMN ? {} : { separateOrderId: column };
}

/**
 * L'issue par payeur, par mandat (E4b), par engagement (P2) et par commande à part, dans
 * `public.invoice_monthly_outcome`.
 *
 * 🔴 Le déclencheur `invoice_monthly_outcome_final` refuse de toucher une
 * issue `issued` : un refus n'écrase donc qu'un refus (`outcome = blocked`
 * dans le `where`), et une émission qui croiserait une autre émission du
 * même payeur échoue sur la clé primaire avec sa transaction — numéro compris.
 *
 * L'issue émise s'écrit sans `upsert` : il viserait la clé primaire par la
 * liste de ses colonnes, et le code en service n'émettrait plus rien le jour
 * où une migration élargit cette clé.
 */
@Injectable()
export class PrismaMonthlyInvoiceOutcomes extends MonthlyInvoiceOutcomes {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async recordIssued(key: MonthlyInvoiceOutcomeKey, invoiceId: string): Promise<void> {
    const columns = { ...this.columns(key), outcome: ISSUED_OUTCOME, invoiceId, message: null };
    const { count } = await this.prisma.invoiceMonthlyOutcome.updateMany({
      where: { ...this.id(key), outcome: BLOCKED_OUTCOME },
      data: columns,
    });
    if (count === 0) {
      await this.prisma.invoiceMonthlyOutcome.create({ data: columns });
    }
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
      separateOrderId: key.separateOrderId ?? NO_SEPARATE_ORDER_COLUMN,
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
