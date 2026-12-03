import { Injectable } from "@nestjs/common";

import { IssuedCreditNotes } from "../../../invoicing/channels/readings/issued-credit-notes.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import {
  IssuedCreditNotesReader,
  type IssuedCreditNote,
} from "../domain/ports/issued-credit-notes.reader.js";
import { issuedCreditNoteOf } from "./issued-credit-note.rows.js";

/**
 * **Les avoirs d'une période d'émission** — au canal de la facture
 * (`IssuedCreditNotes`), puis les bons qu'ils nomment dans `invoice_order` :
 * deux requêtes.
 */
@Injectable()
export class PrismaIssuedCreditNotesReader extends IssuedCreditNotesReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly creditNotes: IssuedCreditNotes,
  ) {
    super();
  }

  async issuedBetween(fromDay: string, toDay: string): Promise<readonly IssuedCreditNote[]> {
    const notes = await this.creditNotes.issuedBetween(fromDay, toDay);
    if (notes.length === 0) {
      return [];
    }
    const orders = await this.prisma.invoiceOrder.findMany({
      where: { invoiceId: { in: notes.map((note) => note.id) } },
      select: { invoiceId: true, orderNumber: true },
      orderBy: { position: "asc" },
    });
    return notes.map((note) =>
      issuedCreditNoteOf({
        ...note,
        orders: orders.filter((order) => order.invoiceId === note.id),
      }),
    );
  }
}
