import type { Buffer } from "node:buffer";

import { orderDocumentFileName } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { PrintableIdentity } from "../../../../../legal-entities/channels/readings/index.js";
import { BrandLogoSource } from "../../../../../platform/brand/brand-logo.source.js";
import { HandedOverClientNotesReader } from "../../../../delivery-notes/domain/ports/handed-over-client-notes.reader.js";
import { billingSumsNotes } from "../../../../orders/domain/entities/order-billing.js";
import { OrderNotFoundError } from "../../../../orders/domain/errors/order-errors.js";
import type { OwnedOrder } from "../../../../orders/domain/ports/order.reader.js";
import { clientSheetOf } from "../../../../orders/domain/services/order-sheet.js";
import type { RetailSale } from "../../domain/entities/retail-sale.js";
import { RetailReceiptSellerUnknownError } from "../../domain/errors/retail-receipt-errors.js";
import { RetailOrderReader } from "../../domain/ports/retail-order.reader.js";
import { deliveredRatesOf, type RetailOrder } from "../../domain/services/retail-order.js";
import { type DeliveredPaper, retailReceiptOf } from "../../domain/services/retail-receipt.js";
import { renderRetailReceiptPdf } from "../../domain/services/retail-receipt-pdf.js";

/** Un reçu rendu, et le nom proposé au téléchargement. */
export interface RetailReceiptPdf {
  readonly bytes: Buffer;
  readonly fileName: string;
}

/**
 * **Établit le reçu d'une vente**, pour le client comme pour l'équipe : le même
 * papier. Aucun mur ici — chaque handler a appliqué le sien avant de donner la
 * vente et la commande.
 */
@Injectable()
export class RetailReceiptDocuments {
  constructor(
    private readonly retailOrders: RetailOrderReader,
    private readonly notes: HandedOverClientNotesReader,
    private readonly identities: PrintableIdentity,
    private readonly logo: BrandLogoSource,
  ) {}

  /**
   * @throws {RetailReceiptMismatchError} le détail ne fait pas la vente.
   * @throws {RetailReceiptWithoutTtcError}
   * @throws {RetailReceiptSellerUnknownError}
   */
  async pdfOf(sale: RetailSale, owned: OwnedOrder): Promise<RetailReceiptPdf> {
    const { legalEntityId, orderNumber } = sale.toState();
    const seller = await this.identities.of(legalEntityId);
    if (seller === null) {
      throw new RetailReceiptSellerUnknownError(legalEntityId);
    }
    const order = await this.retailOrders.orderOf(owned.view.id);
    if (order === null) {
      throw new OrderNotFoundError(owned.view.id);
    }
    const receipt = retailReceiptOf({
      sale,
      seller,
      method: owned.view.fulfillmentMethod,
      papers: await this.papersOf(order, owned),
      pretaxOnly: deliveredRatesOf(order) === null,
    });
    return {
      bytes: await renderRetailReceiptPdf(receipt, { logo: await this.logo.load() }),
      fileName: orderDocumentFileName(orderNumber, owned.view.customerLabel, "recu"),
    };
  }

  /** Le livré, lu là où la vente l'a lu : la commande, ou la somme de ses bons remis. */
  private async papersOf(
    order: RetailOrder,
    owned: OwnedOrder,
  ): Promise<readonly DeliveredPaper[]> {
    const { view } = owned;
    // Le reçu dit ce qui a été payé : la ligne offerte n'y est pas.
    const paid = view.lines.filter((line) => line.gift !== true);
    if (!billingSumsNotes(order.partial, order.notes)) {
      const sheet = { ...view, lines: paid };
      return [clientSheetOf(sheet, owned.billedCustomer, owned.buyerPhone, owned.revision)];
    }
    // Un bon d'avant la marque se replie sur les articles que la commande n'a qu'offerts.
    const paidSkus = new Set(paid.map((line) => line.sku));
    const onlyOffered = new Set(
      view.lines.filter((line) => line.gift && !paidSkus.has(line.sku)).map((line) => line.sku),
    );
    return (await this.notes.notesOf(owned)).map((note) => ({
      ...note,
      lines: note.lines.filter((line) => !(line.gift ?? onlyOffered.has(line.sku))),
    }));
  }
}
