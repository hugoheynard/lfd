import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import {
  CardGroupedInvoiceOutcomes,
  CardGroupedOutcomeReader,
  type CardGroupedOutcome,
  type CardGroupedOutcomeKey,
} from "../domain/ports/card-grouped-invoice-outcomes.js";

const ISSUED: CardGroupedOutcome = "issued";
const EMPTY: CardGroupedOutcome = "empty";
const BLOCKED: CardGroupedOutcome = "blocked";

/** La clé primaire composée de `card_grouped_invoice_outcome`. */
function whereKey(key: CardGroupedOutcomeKey) {
  return {
    legalEntityId_payerCompanyId_periodClosesAt: {
      legalEntityId: key.legalEntityId,
      payerCompanyId: key.payerCompanyId,
      periodClosesAt: key.periodClosesAt,
    },
  };
}

function outcomeOf(raw: string): CardGroupedOutcome | null {
  return [ISSUED, EMPTY, BLOCKED].find((known) => known === raw) ?? null;
}

/** L'issue de la facture regroupée d'un payeur pour une clôture. */
@Injectable()
export class PrismaCardGroupedOutcomeReader extends CardGroupedOutcomeReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async outcomeOf(key: CardGroupedOutcomeKey): Promise<CardGroupedOutcome | null> {
    const row = await this.prisma.cardGroupedInvoiceOutcome.findUnique({
      where: whereKey(key),
      select: { outcome: true },
    });
    return row === null ? null : outcomeOf(row.outcome);
  }
}

/**
 * L'écriture de l'issue. 🔴 Le déclencheur `card_grouped_invoice_outcome_final`
 * refuse de toucher une issue `issued` : vide et signalée ne s'écrasent donc
 * que sur une issue qui n'est pas émise (`NOT: { outcome: issued }`).
 */
@Injectable()
export class PrismaCardGroupedInvoiceOutcomes extends CardGroupedInvoiceOutcomes {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async recordIssued(key: CardGroupedOutcomeKey, invoiceId: string, at: Date): Promise<void> {
    await this.write(key, { outcome: ISSUED, invoiceId, message: null }, at);
  }

  async recordEmpty(key: CardGroupedOutcomeKey, at: Date): Promise<void> {
    await this.write(key, { outcome: EMPTY, invoiceId: null, message: null }, at);
  }

  async recordBlocked(key: CardGroupedOutcomeKey, message: string, at: Date): Promise<boolean> {
    const { count } = await this.prisma.cardGroupedInvoiceOutcome.createMany({
      data: [{ ...key, outcome: BLOCKED, message, recordedAt: at, updatedAt: at }],
      skipDuplicates: true,
    });
    if (count > 0) {
      return true;
    }
    const changed = await this.prisma.cardGroupedInvoiceOutcome.updateMany({
      where: {
        ...key,
        NOT: [{ outcome: ISSUED }, { outcome: BLOCKED, message }],
      },
      data: { outcome: BLOCKED, invoiceId: null, message, updatedAt: at },
    });
    return changed.count > 0;
  }

  private async write(
    key: CardGroupedOutcomeKey,
    columns: {
      readonly outcome: string;
      readonly invoiceId: string | null;
      readonly message: null;
    },
    at: Date,
  ): Promise<void> {
    const { count } = await this.prisma.cardGroupedInvoiceOutcome.createMany({
      data: [{ ...key, ...columns, recordedAt: at, updatedAt: at }],
      skipDuplicates: true,
    });
    if (count > 0) {
      return;
    }
    await this.prisma.cardGroupedInvoiceOutcome.updateMany({
      where: { ...key, NOT: { outcome: ISSUED } },
      data: { ...columns, updatedAt: at },
    });
  }
}
