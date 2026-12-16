import type { FolieShopArticleLabelView } from "./article-label.js";
import type { FolieShopNamedStockLocation } from "./stock-count.js";

/**
 * Les pertes du stock de la Folie Shop (`plan-stock.md`, § 5.8), telles que
 * `/folie-shop/admin/stock/write-offs` les rend : des pièces, aucune valeur.
 */

export type FolieShopWriteOffReason = "damaged" | "stolen" | "lost" | "sample" | "other";
export type FolieShopWriteOffStatus = "pending_approval" | "posted" | "rejected";

export interface FolieShopWriteOffLineView {
  readonly binId: string;
  readonly binCode: string;
  readonly sku: string;
  readonly quantity: number;
  /** `null` : le catalogue ne connaît pas ce SKU. */
  readonly article: FolieShopArticleLabelView | null;
}

/** `GET …/stock/write-offs?status=` (200 au plus) et `GET …/stock/write-offs/:id`. */
export interface FolieShopWriteOffView {
  readonly id: string;
  readonly reference: string;
  readonly location: FolieShopNamedStockLocation;
  readonly reason: FolieShopWriteOffReason;
  readonly note: string | null;
  readonly status: FolieShopWriteOffStatus;
  readonly lines: readonly FolieShopWriteOffLineView[];
  readonly declaredBy: string;
  readonly declaredAt: string;
  /** Quand les pièces sont sorties du stock. */
  readonly postedAt: string | null;
  /** `null` : pas approuvée, ou sous le seuil. */
  readonly approvedBy: string | null;
  readonly rejectedAt: string | null;
  readonly rejectedBy: string | null;
  readonly rejectionReason: string | null;
}

/** `POST …/stock/write-offs`. Le motif « autre » demande une note. */
export interface DeclareFolieShopWriteOffPayload {
  readonly locationId: string;
  readonly reason: FolieShopWriteOffReason;
  readonly note: string | null;
  /** 500 au plus ; un article une seule fois par adresse. */
  readonly lines: readonly {
    readonly binId: string;
    readonly sku: string;
    readonly quantity: number;
  }[];
}
