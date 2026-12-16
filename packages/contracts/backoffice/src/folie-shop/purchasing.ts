import type { FolieShopArticleLabelView } from "./article-label.js";
import type { FolieShopListedStatus } from "./catalogue-text.js";

/**
 * Les achats de la Folie Shop, tels que les routes
 * `/folie-shop/admin/purchasing/…` les rendent
 * (`documentation/folie-shop/plan-stock.md`, § 4.1 à § 4.4) : des pièces et
 * des dates, jamais un prix — les prix et les frais sont dans
 * `purchasing-value.ts`, sous un autre droit. La liste de colisage est dans
 * `packing-list.ts`.
 */

/** Le corps de `POST …/suppliers` et de `PATCH …/suppliers/:id`. */
export interface FolieShopSupplierDetails {
  readonly name: string;
  /** ISO 3166-1 alpha-2. */
  readonly countryCode: string;
  readonly contact: string | null;
  /** ISO 4217 ; copiée sur chaque commande à son brouillon. */
  readonly currencyCode: string;
  readonly manufacturingLeadDays: number;
  readonly transitLeadDays: number;
}

/** `GET …/suppliers` et `GET …/suppliers/:id`. */
export interface FolieShopSupplierView extends FolieShopSupplierDetails {
  readonly id: string;
  readonly status: FolieShopListedStatus;
}

/** Des pièces d'un SKU : dans un carton fournisseur, ou dans un carton annoncé. */
export interface FolieShopSkuPieces {
  readonly sku: string;
  readonly pieces: number;
}

/** Les pièces d'un SKU, l'article nommé. */
export interface FolieShopNamedSkuPieces extends FolieShopSkuPieces {
  /** `null` : le catalogue ne connaît pas ce SKU. */
  readonly article: FolieShopArticleLabelView | null;
}

/** `GET …/currencies` : les devises acceptées, par code. */
export interface FolieShopCurrencyView {
  /** ISO 4217. */
  readonly code: string;
  /** Les décimales de son unité mineure : 2 pour le dollar, 0 pour le yen. */
  readonly exponent: number;
}

/** `GET …/warehouses` : les entrepôts en service, par nom. */
export interface FolieShopDestinationWarehouseView {
  readonly id: string;
  readonly name: string;
}

/** `GET …/supplier-packs?supplierId=`. Un carton ne se modifie pas : il s'archive. */
export interface FolieShopSupplierPackView {
  readonly id: string;
  readonly supplierId: string;
  readonly reference: string;
  readonly barcode: string | null;
  readonly status: FolieShopListedStatus;
  readonly lines: readonly FolieShopSkuPieces[];
}

/** `POST …/supplier-packs`. */
export interface DeclareFolieShopSupplierPackPayload {
  readonly supplierId: string;
  readonly reference: string;
  readonly barcode: string | null;
  readonly lines: readonly FolieShopSkuPieces[];
}

export type FolieShopPurchaseOrderStatus = "draft" | "placed" | "cancelled" | "closed";

/** `GET …/orders?status=` : une commande sans ses lignes. */
export interface FolieShopPurchaseOrderSummaryView {
  readonly id: string;
  readonly reference: string;
  readonly supplierId: string;
  readonly supplierName: string;
  readonly supplierReference: string | null;
  readonly currencyCode: string;
  readonly destinationLocationId: string;
  /** Un jour de Paris, `AAAA-MM-JJ`. */
  readonly estimatedArrivalOn: string;
  readonly status: FolieShopPurchaseOrderStatus;
  readonly draftedAt: string;
  readonly placedAt: string | null;
  /** La saison qu'elle sert ; `null` : aucune. */
  readonly seasonId: string | null;
  readonly seasonCode: string | null;
  readonly pieces: number;
}

/** Un SKU d'une ligne : une ligne en cartons en a plusieurs. */
export interface FolieShopPurchaseOrderItemView {
  readonly id: string;
  readonly sku: string;
  readonly pieces: number;
  /**
   * En conteneur, quel que soit son avancement, annulés et perdus exceptés ;
   * plus ce qui est arrivé sans être annoncé et rattaché à cette commande.
   */
  readonly shipped: number;
  /** Arrivées à l'entrepôt, abîmées comprises. */
  readonly received: number;
  /** `null` : le catalogue ne connaît pas ce SKU. */
  readonly article: FolieShopArticleLabelView | null;
}

export interface FolieShopPurchaseOrderLineView {
  readonly id: string;
  readonly position: number;
  /** Les deux ensemble, ou aucun : une ligne est en cartons ou en pièces. */
  readonly packId: string | null;
  readonly packCount: number | null;
  /** Un prix est posé ; lequel se lit sous `folie_shop_stock_value`. */
  readonly priced: boolean;
  readonly items: readonly FolieShopPurchaseOrderItemView[];
}

/** `GET …/orders/:id`. */
export interface FolieShopPurchaseOrderView extends FolieShopPurchaseOrderSummaryView {
  readonly lines: readonly FolieShopPurchaseOrderLineView[];
}

/** `POST …/orders`. */
export interface DraftFolieShopPurchaseOrderPayload {
  readonly supplierId: string;
  readonly destinationLocationId: string;
  /** `null` : aujourd'hui plus les délais du fournisseur. */
  readonly estimatedArrivalOn: string | null;
  readonly supplierReference: string | null;
  /** `null` : aucune saison. */
  readonly seasonId: string | null;
}

/** `POST …/orders/:id/lines/packs`. */
export interface AddFolieShopPackLinePayload {
  readonly packId: string;
  readonly packCount: number;
}

/** `PATCH …/orders/:id/estimated-arrival`. */
export interface ChangeFolieShopEstimatedArrivalPayload {
  readonly estimatedArrivalOn: string;
}

/** `PATCH …/orders/:id/supplier-reference`. */
export interface ChangeFolieShopSupplierReferencePayload {
  readonly supplierReference: string | null;
}

/** `PUT …/orders/:id/season`, sur un brouillon ; `null` l'en détache. */
export interface ChangeFolieShopOrderSeasonPayload {
  readonly seasonId: string | null;
}

/** `GET …/to-ship?supplierId=` : un article de commande qui attend un conteneur. */
export interface FolieShopItemToShipView {
  readonly orderItemId: string;
  readonly orderId: string;
  readonly orderReference: string;
  readonly sku: string;
  readonly ordered: number;
  readonly remaining: number;
  /** `null` : le catalogue ne connaît pas ce SKU. */
  readonly article: FolieShopArticleLabelView | null;
}

export type FolieShopShipmentStatus =
  "planned" | "in_transit" | "arrived" | "received" | "cancelled" | "lost";

/** `GET …/shipments?status=` : un conteneur sans ses lignes. Les dates sont des jours de Paris. */
export interface FolieShopShipmentSummaryView {
  readonly id: string;
  readonly reference: string;
  readonly carrier: string | null;
  readonly destinationLocationId: string;
  readonly status: FolieShopShipmentStatus;
  readonly departedOn: string | null;
  readonly expectedArrivalOn: string | null;
  readonly arrivedOn: string | null;
  readonly pieces: number;
  /** Déduit par le serveur : le jour prévu est passé et il n'est pas arrivé. */
  readonly late: boolean;
}

export interface FolieShopShipmentLineView {
  readonly orderItemId: string;
  readonly orderId: string;
  readonly orderReference: string;
  readonly sku: string;
  readonly pieces: number;
  /** `null` : le catalogue ne connaît pas ce SKU. */
  readonly article: FolieShopArticleLabelView | null;
}

/** Un carton annoncé par la liste de colisage d'un fournisseur. */
export interface FolieShopAnnouncedCartonView {
  readonly number: string;
  readonly lines: readonly FolieShopNamedSkuPieces[];
}

/** La liste de colisage en vigueur d'un fournisseur pour ce conteneur. */
export interface FolieShopPackingListView {
  readonly id: string;
  readonly supplierId: string;
  readonly fileName: string;
  readonly importedAt: string;
  readonly cartons: readonly FolieShopAnnouncedCartonView[];
}

/** `GET …/shipments/:id`. */
export interface FolieShopShipmentView extends FolieShopShipmentSummaryView {
  readonly lines: readonly FolieShopShipmentLineView[];
  readonly packingLists: readonly FolieShopPackingListView[];
}

/** `POST …/shipments`. */
export interface PlanFolieShopShipmentPayload {
  readonly reference: string;
  readonly carrier: string | null;
  readonly destinationLocationId: string;
  readonly expectedArrivalOn: string | null;
}

/** `PATCH …/shipments/:id/details`. */
export interface ChangeFolieShopShipmentDetailsPayload {
  readonly reference: string;
  readonly carrier: string | null;
}

/** `PATCH …/shipments/:id/destination`. */
export interface ChangeFolieShopShipmentDestinationPayload {
  readonly destinationLocationId: string;
}

/** `PATCH …/shipments/:id/expected-arrival`. */
export interface ChangeFolieShopExpectedArrivalPayload {
  readonly expectedArrivalOn: string;
}

/** `PUT …/shipments/:id/lines/:orderItemId` : le total de l'article dans ce conteneur. */
export interface SetFolieShopShipmentLinePayload {
  readonly pieces: number;
}

/** `POST …/shipments/:id/depart` : un départ constaté, jamais à venir. */
export interface RecordFolieShopDeparturePayload {
  readonly departedOn: string;
}

/** `POST …/shipments/:id/arrive` : une arrivée constatée, jamais à venir. */
export interface RecordFolieShopArrivalPayload {
  readonly arrivedOn: string;
}
