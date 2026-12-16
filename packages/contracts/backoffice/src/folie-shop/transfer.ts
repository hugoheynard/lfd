import type { FolieShopArticleLabelView } from "./article-label.js";
import type { FolieShopStockLocationKind } from "./stock.js";

/**
 * Les transferts de la Folie Shop, tels que les routes
 * `/folie-shop/admin/stock/transfers…` les rendent
 * (`documentation/folie-shop/plan-stock.md`, § 5.7, § 6) : des pièces et des
 * jours, aucun montant.
 */

export type FolieShopTransferStatus = "draft" | "prepared" | "shipped" | "received" | "cancelled";

/** Les deux comptages : au départ, adresse par adresse, puis à l'arrivée. */
export type FolieShopTransferScanPhase = "picking" | "arrival";

/** Pourquoi des pièces expédiées ne sont pas arrivées. */
export type FolieShopTransferLossReason = "lost_in_transit";

/** Un bout du trajet. */
export interface FolieShopTransferEndView {
  readonly id: string;
  readonly name: string;
  readonly kind: FolieShopStockLocationKind;
}

/** `GET …/transfers?status=` : `open` par défaut, ni arrivé ni annulé. */
export interface FolieShopTransferSummaryView {
  readonly id: string;
  readonly reference: string;
  readonly origin: FolieShopTransferEndView;
  readonly destination: FolieShopTransferEndView;
  readonly status: FolieShopTransferStatus;
  /** Un jour de Paris, `AAAA-MM-JJ`. */
  readonly expectedArrivalOn: string | null;
  readonly pieces: number;
  readonly draftedAt: string;
  readonly shippedAt: string | null;
  readonly receivedAt: string | null;
  /** Expédié, et son jour prévu est passé. */
  readonly late: boolean;
}

/** Un article du transfert ; un SKU n'a qu'une ligne. */
export interface FolieShopTransferLineView {
  readonly sku: string;
  readonly quantity: number;
  /** Pris à l'origine, toutes adresses ensemble. */
  readonly picked: number;
  readonly counted: number;
  /** Les trois : `null` tant que le transfert n'est pas réceptionné. */
  readonly received: number | null;
  readonly lost: number | null;
  readonly lossReason: FolieShopTransferLossReason | null;
  /** `null` : le catalogue ne connaît pas ce SKU. */
  readonly article: FolieShopArticleLabelView | null;
}

/** Des pièces prises ou comptées que le transfert ne demande pas. */
export interface FolieShopTransferUnexpectedView {
  readonly sku: string;
  readonly picked: number;
  readonly counted: number;
  /** `null` : le catalogue ne connaît pas ce SKU. */
  readonly article: FolieShopArticleLabelView | null;
}

/** Une lecture dont le code ne désigne aucun article. `binId` : `null` à l'arrivée. */
export interface FolieShopTransferSetAsideScanView {
  readonly phase: FolieShopTransferScanPhase;
  readonly scanId: string;
  readonly code: string;
  readonly binId: string | null;
}

/** `GET …/transfers/:id`. */
export interface FolieShopTransferView {
  readonly id: string;
  readonly reference: string;
  readonly origin: FolieShopTransferEndView;
  readonly destination: FolieShopTransferEndView;
  readonly status: FolieShopTransferStatus;
  readonly expectedArrivalOn: string | null;
  readonly late: boolean;
  /** L'adresse où les pièces sont entrées ; `null` jusqu'à la réception. */
  readonly receivingBinId: string | null;
  readonly draftedAt: string;
  readonly preparedAt: string | null;
  readonly shippedAt: string | null;
  readonly receivedAt: string | null;
  readonly cancelledAt: string | null;
  readonly lines: readonly FolieShopTransferLineView[];
  readonly unexpected: readonly FolieShopTransferUnexpectedView[];
  readonly setAside: readonly FolieShopTransferSetAsideScanView[];
}

/** Un article à prendre, ou pris, à une adresse. */
export interface FolieShopPickingStopView {
  readonly binId: string;
  /** `null` : l'adresse ne tient plus ce SKU, et des pièces y sont notées prises. */
  readonly binCode: string | null;
  readonly sku: string;
  readonly picked: number;
  /** Ce qu'il reste à prendre ici, proposé par le serveur. */
  readonly toPick: number;
  /** `null` : le catalogue ne connaît pas ce SKU. */
  readonly article: FolieShopArticleLabelView | null;
}

/** `GET …/transfers/:id/picking-list`, triée par adresse. */
export interface FolieShopPickingListView {
  readonly transferId: string;
  readonly reference: string;
  readonly stops: readonly FolieShopPickingStopView[];
  /** Des pièces demandées qu'aucune adresse ne tient. */
  readonly missing: readonly {
    readonly sku: string;
    readonly quantity: number;
    readonly article: FolieShopArticleLabelView | null;
  }[];
}

/** `POST …/transfers`. */
export interface DraftFolieShopTransferPayload {
  readonly originLocationId: string;
  readonly destinationLocationId: string;
  readonly expectedArrivalOn: string | null;
  readonly lines: readonly { readonly sku: string; readonly quantity: number }[];
}

/** `PUT …/transfers/:id/lines/:sku`. */
export interface SetFolieShopTransferLinePayload {
  readonly quantity: number;
}

/** `PUT …/transfers/:id/expected-arrival`. */
export interface ChangeFolieShopTransferArrivalPayload {
  readonly expectedArrivalOn: string;
}

/** Ce qui est pris d'un SKU à une adresse ; zéro l'efface. */
export interface FolieShopTransferPickPayload {
  readonly binId: string;
  readonly sku: string;
  readonly quantity: number;
}

/** `PUT …/transfers/:id/picks` : les adresses non citées ne bougent pas. */
export interface SetFolieShopTransferPicksPayload {
  readonly picks: readonly FolieShopTransferPickPayload[];
}

/** `POST …/transfers/:id/pick-scans` : 500 lectures au plus, dans l'ordre. */
export interface RecordFolieShopPickScansPayload {
  readonly scans: readonly {
    readonly scanId: string;
    readonly code: string;
    readonly binId: string;
  }[];
}

/** `POST …/transfers/:id/arrival-scans` : 500 lectures au plus, dans l'ordre. */
export interface RecordFolieShopArrivalScansPayload {
  readonly scans: readonly { readonly scanId: string; readonly code: string }[];
}

/** `PUT …/transfers/:id/counts/:sku` : remplace ce que les lectures ont donné. */
export interface SetFolieShopTransferCountPayload {
  readonly counted: number;
}

/** `POST …/transfers/:id/receive`. */
export interface ReceiveFolieShopTransferPayload {
  /** `null` : l'adresse de naissance de la destination. */
  readonly binId: string | null;
  /** Demandé quand rien n'est compté, refusé sinon. */
  readonly everythingLost: boolean;
}
