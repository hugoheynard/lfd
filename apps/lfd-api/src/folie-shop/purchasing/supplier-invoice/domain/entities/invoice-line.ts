import type { PurchaseOrderStatus } from "../../../purchase-order/domain/entities/purchase-order.js";
import type { InvoiceGap } from "../services/invoice-gaps.js";

/** Un écart accepté, tel qu'il était quand on l'a accepté. */
export interface AcceptedGap extends InvoiceGap {
  readonly reason: string;
  readonly acceptedAt: Date;
}

/** Le rapprochement figé à la validation. */
export interface SettledPieces {
  readonly ordered: number;
  readonly received: number;
  /** Les pièces que d'autres factures validées couvraient déjà. */
  readonly invoicedBefore: number;
}

/** Une ligne de facture : des pièces d'un article de commande, au prix facturé. */
export interface SupplierInvoiceLine {
  readonly orderItemId: string;
  readonly position: number;
  readonly pieces: number;
  /** Par pièce, dans la devise de la facture, en unité mineure. */
  readonly unitPriceMinor: number;
  readonly acceptedGaps: readonly AcceptedGap[];
  /** `null` tant que la facture n'est pas validée. */
  readonly settled: SettledPieces | null;
}

/** Un article de commande, vu d'une facture. */
export interface InvoiceableItem {
  readonly orderItemId: string;
  readonly orderId: string;
  readonly orderReference: string;
  readonly orderStatus: PurchaseOrderStatus;
  /** Faux pour un brouillon, même abandonné : rien n'a été commandé. */
  readonly placed: boolean;
  readonly supplierId: string;
  readonly currencyCode: string;
  readonly sku: string;
  readonly ordered: number;
  /** Le prix commandé ; une commande passée en a toujours un. */
  readonly unitPriceMinor: number;
  /** Dans un conteneur prévu, en route ou arrivé, pas encore reçu. */
  readonly enRoute: number;
}
