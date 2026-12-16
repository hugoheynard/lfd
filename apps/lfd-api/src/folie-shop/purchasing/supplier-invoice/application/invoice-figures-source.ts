import { Injectable } from "@nestjs/common";

import { ReceivedQuantitiesReader } from "../../../stock/channels/index.js";
import type { InvoiceableItem } from "../domain/entities/invoice-line.js";
import { ValidatedInvoicePieces } from "../domain/ports/validated-invoice-pieces.js";
import type { InvoiceFigures } from "../domain/services/invoice-figures.js";

/**
 * Réunit commandé, reçu et déjà facturé, pour l'écran comme pour la
 * validation : un seul calcul du rapprochement. Le reçu vient du stock, par sa
 * lecture publiée. Pour valider, les articles viennent du verrou des
 * commandes, et le reçu comme le déjà facturé se lisent APRÈS lui.
 */
@Injectable()
export class InvoiceFiguresSource {
  constructor(
    private readonly received: ReceivedQuantitiesReader,
    private readonly validated: ValidatedInvoicePieces,
  ) {}

  async of(
    items: ReadonlyMap<string, InvoiceableItem>,
  ): Promise<ReadonlyMap<string, InvoiceFigures>> {
    const ids = [...items.keys()];
    const received = await this.received.receivedOf(ids);
    const validated = await this.validated.piecesOf(ids);
    return new Map(
      [...items].map(([id, item]) => [
        id,
        { item, receipts: received.get(id) ?? [], invoicedBefore: validated.get(id) ?? 0 },
      ]),
    );
  }
}
