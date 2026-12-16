import type { FolieShopArticleLabelView } from "./article-label.js";

/**
 * Les réceptions de la Folie Shop, telles que les routes
 * `/folie-shop/admin/stock/receipts…` les rendent
 * (`documentation/folie-shop/plan-stock.md`, § 5.6, § 6) : des pièces, aucun
 * montant ni taux. Le change et la valeur sont à part, sous
 * `/folie-shop/admin/stock-value/receipts…` et le droit `folie_shop_stock_value`.
 */

export type FolieShopReceiptStatus = "counting" | "validated";

/** Bonne, ou abîmée : elle entre alors en quarantaine. */
export type FolieShopScanCondition = "good" | "damaged";

/** `GET …/receipts/awaited` : un conteneur arrivé, sans réception ouverte. */
export interface FolieShopAwaitedShipmentView {
  readonly id: string;
  readonly reference: string;
  readonly warehouseId: string;
  /** Un jour de Paris, `AAAA-MM-JJ`. */
  readonly arrivedOn: string;
  readonly pieces: number;
}

/** `GET …/receipts?status=` : une réception sans ses lignes. */
export interface FolieShopReceiptSummaryView {
  readonly id: string;
  readonly shipmentId: string;
  readonly shipmentReference: string;
  readonly warehouseId: string;
  readonly status: FolieShopReceiptStatus;
  readonly openedAt: string;
  readonly validatedAt: string | null;
}

/** Une ligne par article de commande, annoncé par le conteneur ou rattaché. */
export interface FolieShopReceiptLineView {
  readonly id: string;
  readonly orderItemId: string;
  readonly orderReference: string;
  readonly supplierName: string;
  readonly sku: string;
  readonly expected: number;
  readonly good: number;
  readonly damaged: number;
  /** Compté moins attendu : négatif, il manque des pièces. */
  readonly gap: number;
  /** Le conteneur ne l'annonçait pas : l'équipe l'a rattachée à cette commande. */
  readonly attached: boolean;
  /** `null` : le catalogue ne connaît pas ce SKU. */
  readonly article: FolieShopArticleLabelView | null;
}

/** Des pièces que le conteneur n'annonçait pas et qu'aucune commande ne porte. */
export interface FolieShopUnexpectedItemView {
  readonly sku: string;
  readonly good: number;
  readonly damaged: number;
  /** `false` : à rattacher ou à déclarer avant de valider. */
  readonly offOrder: boolean;
  /** `null` : le catalogue ne connaît pas ce SKU. */
  readonly article: FolieShopArticleLabelView | null;
}

/** Une lecture dont le code ne désigne aucun article, ou en désigne deux. */
export interface FolieShopSetAsideScanView {
  readonly scanId: string;
  readonly code: string;
  readonly outcome: "unknown_code" | "ambiguous_code";
  readonly condition: FolieShopScanCondition;
}

/** `GET …/receipts/:id`. */
export interface FolieShopReceiptView extends FolieShopReceiptSummaryView {
  readonly binId: string;
  readonly lines: readonly FolieShopReceiptLineView[];
  readonly unexpected: readonly FolieShopUnexpectedItemView[];
  readonly setAside: readonly FolieShopSetAsideScanView[];
  /** Les devises dont il manque le taux pour valider. */
  readonly missingRates: readonly string[];
}

/** `GET …/receipts/:id/unexpected/:sku/order-items`. */
export interface FolieShopAttachableItemView {
  readonly orderItemId: string;
  readonly orderReference: string;
  readonly supplierName: string;
  readonly currencyCode: string;
  readonly sku: string;
  /** Ce qui restait à expédier ; zéro n'empêche pas de rattacher. */
  readonly remaining: number;
}

/** `POST …/receipts`. `binId` à `null` : l'adresse de naissance de l'entrepôt. */
export interface OpenFolieShopReceiptPayload {
  readonly shipmentId: string;
  readonly binId: string | null;
}

/** `PUT …/receipts/:id/bin`. */
export interface SetFolieShopReceivingBinPayload {
  readonly binId: string;
}

/** Une lecture, sous l'identifiant tiré au poste. */
export interface FolieShopReceiptScanPayload {
  readonly scanId: string;
  readonly code: string;
  readonly condition: FolieShopScanCondition;
}

/** `POST …/receipts/:id/scans` : 500 lectures au plus, dans l'ordre. */
export interface RecordFolieShopReceiptScansPayload {
  readonly scans: readonly FolieShopReceiptScanPayload[];
}

/** `PUT …/receipts/:id/counts/:sku` : le compté remplace ce que les lectures ont donné. */
export interface SetFolieShopReceiptCountPayload {
  readonly good: number;
  readonly damaged: number;
}

/** `PUT …/receipts/:id/unexpected/:sku/order-item`. */
export interface AttachFolieShopItemPayload {
  readonly orderItemId: string;
}

/** `PUT …/stock-value/receipts/:id/rates/:currencyCode` : 1 euro = `1.0832` dollar. */
export interface SetFolieShopReceiptRatePayload {
  readonly perEuro: string;
  /** Un jour passé ou aujourd'hui, `AAAA-MM-JJ`. */
  readonly ratedOn: string;
  readonly source: string;
}

/**
 * `GET …/stock-value/receipts/:id`. Les millicentimes d'euro sont en texte :
 * un entier exact, sans plafond.
 */
export interface FolieShopReceiptValueView {
  readonly id: string;
  readonly shipmentReference: string;
  readonly status: FolieShopReceiptStatus;
  /** Les devises des lignes, hors euro ; `rate` à `null` : taux à saisir. */
  readonly currencies: readonly {
    readonly code: string;
    readonly rate: SetFolieShopReceiptRatePayload | null;
  }[];
  /** `null` tant que la réception n'est pas validée. */
  readonly entered: {
    readonly lines: readonly {
      readonly lineId: string;
      readonly orderReference: string;
      readonly sku: string;
      readonly pieces: number;
      /** Dans l'unité mineure de `currencyCode`. */
      readonly unitPriceMinor: number;
      readonly currencyCode: string;
      readonly goodsMillicents: string;
      readonly landedMillicents: string;
      readonly article: FolieShopArticleLabelView | null;
    }[];
    readonly offOrder: readonly {
      readonly sku: string;
      readonly pieces: number;
      readonly valueMillicents: string;
      readonly article: FolieShopArticleLabelView | null;
    }[];
    /** Les frais que rien ne pouvait porter. */
    readonly unallocatedMillicents: string;
    readonly totalMillicents: string;
  } | null;
}
