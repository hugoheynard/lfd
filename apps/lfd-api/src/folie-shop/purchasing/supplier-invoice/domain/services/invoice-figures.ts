import type { ReceivedQuantity } from "../../../../stock/channels/index.js";
import type { InvoiceableItem, SupplierInvoiceLine } from "../entities/invoice-line.js";
import { gapsOf, type InvoiceGap } from "./invoice-gaps.js";

/** Tout ce qu'il faut pour rapprocher un article de commande. */
export interface InvoiceFigures {
  readonly item: InvoiceableItem;
  /** Le reçu, dans l'ordre des réceptions. */
  readonly receipts: readonly ReceivedQuantity[];
  /** Les pièces que d'autres factures validées couvrent déjà. */
  readonly invoicedBefore: number;
}

export function receivedPieces(figures: InvoiceFigures): number {
  return figures.receipts.reduce((sum, receipt) => sum + receipt.pieces, 0);
}

/**
 * Des pièces de cet article doivent-elles encore arriver ? Celles d'un
 * conteneur en chemin, même si sa commande est soldée ; ou le reste d'une
 * commande passée. Soldée sans conteneur en chemin, elle n'attend plus rien.
 */
export function awaitsReceipt(figures: InvoiceFigures): boolean {
  const { item } = figures;
  return (
    item.enRoute > 0 || (item.orderStatus === "placed" && receivedPieces(figures) < item.ordered)
  );
}

export function lineGaps(
  line: Pick<SupplierInvoiceLine, "pieces" | "unitPriceMinor">,
  figures: InvoiceFigures,
): readonly InvoiceGap[] {
  return gapsOf({
    pieces: line.pieces,
    unitPriceMinor: line.unitPriceMinor,
    orderedUnitPriceMinor: figures.item.unitPriceMinor,
    received: receivedPieces(figures),
    invoicedBefore: figures.invoicedBefore,
  });
}

/**
 * **Les pièces facturées, réception par réception** (`plan-stock.md`, § 4.7) :
 * elles s'imputent dans l'ordre des réceptions, après celles qu'une facture
 * validée couvre déjà. Ce qui dépasse le reçu n'est imputé nulle part.
 */
export function imputeToReceipts(
  pieces: number,
  figures: Pick<InvoiceFigures, "receipts" | "invoicedBefore">,
): readonly ReceivedQuantity[] {
  let covered = figures.invoicedBefore;
  let left = pieces;
  const imputed: ReceivedQuantity[] = [];
  for (const receipt of figures.receipts) {
    const skipped = Math.min(covered, receipt.pieces);
    const taken = Math.min(left, receipt.pieces - skipped);
    covered -= skipped;
    left -= taken;
    if (taken > 0) {
      imputed.push({ receiptId: receipt.receiptId, pieces: taken });
    }
  }
  return imputed;
}
