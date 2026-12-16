import type { FolieShopArticleLabelView } from "./article-label.js";

/**
 * Les factures fournisseur de la Folie Shop, telles que les routes
 * `/folie-shop/admin/purchasing/supplier-invoices…` les rendent
 * (`documentation/folie-shop/plan-stock.md`, § 4.7). Tout est sous
 * `folie_shop_stock_value`. Les montants sont des entiers, en unité mineure de
 * la devise de la facture.
 */

export type FolieShopSupplierInvoiceStatus = "draft" | "validated" | "cancelled" | "reversed";

/** `GET …/supplier-invoices?status=` : `draft` par défaut, la plus récente d'abord. */
export interface FolieShopSupplierInvoiceSummaryView {
  readonly id: string;
  readonly supplierId: string;
  readonly supplierName: string;
  readonly number: string;
  /** Le jour que porte la facture, `AAAA-MM-JJ`. */
  readonly issuedOn: string;
  readonly currencyCode: string;
  readonly status: FolieShopSupplierInvoiceStatus;
  readonly pieces: number;
  readonly totalMinor: number;
}

/** Facturé et pas reçu, un prix qui n'est pas celui de la commande, reçu et pas facturé. */
export type FolieShopInvoiceGapKind = "unreceived" | "price" | "uninvoiced";

export interface FolieShopInvoiceGapView {
  readonly kind: FolieShopInvoiceGapKind;
  /** Les pièces en cause, au moins une. */
  readonly pieces: number;
  /** Prix facturé moins prix commandé, par pièce ; `null` pour un écart de quantité. */
  readonly unitGapMinor: number | null;
  /** `null` : à accepter, ou à corriger. */
  readonly accepted: { readonly reason: string; readonly acceptedAt: string } | null;
}

/** Une ligne : des pièces d'un article de commande, au prix facturé. */
export interface FolieShopSupplierInvoiceLineView {
  readonly orderItemId: string;
  readonly orderId: string;
  readonly orderReference: string;
  readonly sku: string;
  readonly pieces: number;
  readonly unitPriceMinor: number;
  readonly orderedUnitPriceMinor: number;
  readonly totalMinor: number;
  readonly ordered: number;
  readonly received: number;
  /** Les pièces que d'autres factures validées couvrent déjà. */
  readonly invoicedBefore: number;
  /** Des pièces doivent encore arriver : un écart de prix sur elles ne se valide pas. */
  readonly awaitsReceipt: boolean;
  readonly gaps: readonly FolieShopInvoiceGapView[];
  /** `null` : le catalogue ne connaît pas ce SKU. */
  readonly article: FolieShopArticleLabelView | null;
}

/** Un article reçu des mêmes commandes, qu'aucune facture ne couvre en entier. */
export interface FolieShopUninvoicedItemView {
  readonly orderItemId: string;
  readonly orderId: string;
  readonly orderReference: string;
  readonly sku: string;
  readonly received: number;
  /** Par d'autres factures validées. */
  readonly invoiced: number;
  readonly uninvoiced: number;
  /** `null` : le catalogue ne connaît pas ce SKU. */
  readonly article: FolieShopArticleLabelView | null;
}

/** `GET …/supplier-invoices/:id` : le rapprochement, figé une fois la facture validée. */
export interface FolieShopSupplierInvoiceView {
  readonly id: string;
  readonly supplierId: string;
  readonly supplierName: string;
  readonly number: string;
  readonly issuedOn: string;
  readonly currencyCode: string;
  /** L'exposant ISO 4217 : 2 pour le dollar, 0 pour le yen. */
  readonly currencyExponent: number;
  readonly status: FolieShopSupplierInvoiceStatus;
  readonly draftedAt: string;
  readonly validatedAt: string | null;
  readonly cancelledAt: string | null;
  readonly reversedAt: string | null;
  readonly reversalReason: string | null;
  readonly totalMinor: number;
  readonly lines: readonly FolieShopSupplierInvoiceLineView[];
  /** Une information : elle ne retient pas la validation. */
  readonly receivedNotInvoiced: readonly FolieShopUninvoicedItemView[];
}

/** `PUT …/supplier-invoices/:id/details`. */
export interface ChangeFolieShopSupplierInvoiceDetailsPayload {
  readonly number: string;
  readonly issuedOn: string;
}

/** `POST …/supplier-invoices`. */
export interface DraftFolieShopSupplierInvoicePayload extends ChangeFolieShopSupplierInvoiceDetailsPayload {
  readonly supplierId: string;
  readonly currencyCode: string;
}

/** `PUT …/supplier-invoices/:id/lines/:orderItemId` : une seule ligne par article de commande. */
export interface SetFolieShopSupplierInvoiceLinePayload {
  readonly pieces: number;
  readonly unitPriceMinor: number;
}

/** `PUT …/supplier-invoices/:id/lines/:orderItemId/accepted-gap`. */
export interface AcceptFolieShopInvoiceGapPayload {
  readonly kind: FolieShopInvoiceGapKind;
  /** Les pièces de l'écart telles que l'écran les montrait : s'il a changé, le geste est refusé. */
  readonly pieces: number;
  readonly reason: string;
}

/** `POST …/supplier-invoices/:id/reverse`. */
export interface ReverseFolieShopSupplierInvoicePayload {
  readonly reason: string;
}
