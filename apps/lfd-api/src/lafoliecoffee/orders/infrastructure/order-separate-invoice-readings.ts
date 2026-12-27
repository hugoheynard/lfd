import type { OrderView } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { PeriodQuotePayersReader } from "../domain/ports/period-quote-payers.reader.js";

/** Ce qu'une `OrderView` dit de sa facture à part. */
export type SeparateInvoiceMention = NonNullable<OrderView["separateInvoice"]>;

/** Les colonnes d'une commande que la mention demande. */
export interface SeparableOrderRow {
  readonly id: string;
  readonly orderNumber: string;
  readonly companyId: string | null;
  readonly billedCompanyId: string | null;
  readonly separateInvoiceOrderId: string | null;
}

/**
 * **La facture à part de chaque commande, nommée par la commande qui la
 * donne.** Par lot : rien n'est lu quand aucune commande n'est à part ; sinon
 * une lecture des payeurs, et une des numéros que le lot ne porte pas déjà (le
 * complément sans son origine).
 *
 * Un payeur sur devis de période n'a qu'une facture par clôture : sa marque ne
 * vaut rien, et rien n'est dit.
 */
@Injectable()
export class OrderSeparateInvoiceReadings {
  constructor(
    private readonly prisma: PrismaService,
    private readonly periodQuotePayers: PeriodQuotePayersReader,
  ) {}

  async readingsOf(
    rows: readonly SeparableOrderRow[],
  ): Promise<ReadonlyMap<string, SeparateInvoiceMention>> {
    const marked = rows.flatMap((row) =>
      row.separateInvoiceOrderId === null
        ? []
        : [{ id: row.id, payerId: payerOf(row), mark: row.separateInvoiceOrderId }],
    );
    if (marked.length === 0) {
      return new Map();
    }
    const onQuote = await this.periodQuotePayers.among(
      marked.flatMap(({ payerId }) => payerId ?? []),
    );
    const separate = marked.filter(({ payerId }) => payerId === null || !onQuote.has(payerId));
    const numbers = await this.numbersOf(
      separate.map(({ mark }) => mark),
      rows,
    );
    return new Map(
      separate.flatMap(({ id, mark }) => {
        const orderNumber = numbers.get(mark);
        return orderNumber === undefined ? [] : [[id, { orderNumber }] as const];
      }),
    );
  }

  /** Séquentiel avec les payeurs : sous une transaction, les lectures partagent son client. */
  private async numbersOf(
    marks: readonly string[],
    rows: readonly SeparableOrderRow[],
  ): Promise<ReadonlyMap<string, string>> {
    const known = new Map(rows.map((row) => [row.id, row.orderNumber]));
    const missing = [...new Set(marks)].filter((mark) => !known.has(mark));
    if (missing.length === 0) {
      return known;
    }
    const origins = await this.prisma.order.findMany({
      where: { id: { in: missing } },
      select: { id: true, orderNumber: true },
    });
    return new Map([...known, ...origins.map((row) => [row.id, row.orderNumber] as const)]);
  }
}

/** Le payeur copié à la passation ; une commande sans copie se lit sur sa société. */
function payerOf(row: SeparableOrderRow): string | null {
  return row.billedCompanyId ?? row.companyId;
}
