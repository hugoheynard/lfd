import type { FolieShopArticleLabelView } from "./article-label.js";
import type { FolieShopNamedStockLocation, FolieShopStockCountStatus } from "./stock-count.js";
import type { FolieShopWriteOffLineView, FolieShopWriteOffView } from "./stock-write-off.js";

/**
 * Ce qui attend une deuxième personne, et ce que cela vaut
 * (`plan-stock.md`, § 5.8) : `/folie-shop/admin/stock-value/…`, sous le droit
 * `folie_shop_stock_value`. Les millicentimes d'euro sont en texte : un entier
 * exact, sans plafond.
 */

/** Un inventaire ou une perte qui attend, sans ses lignes. */
export interface FolieShopPendingApprovalView {
  readonly id: string;
  readonly reference: string;
  readonly locationName: string;
  readonly lines: number;
  readonly valueMillicents: string;
}

/** `GET …/stock-value/approvals`. */
export interface FolieShopPendingApprovalsView {
  readonly counts: readonly FolieShopPendingApprovalView[];
  readonly writeOffs: readonly FolieShopPendingApprovalView[];
}

/** `GET …/stock-value/approvals/threshold`. `null` : pas réglé, et tout attend. */
export interface FolieShopApprovalThresholdView {
  readonly amountCents: number | null;
}

/** `PUT …/stock-value/approvals/threshold`. */
export interface SetFolieShopApprovalThresholdPayload {
  readonly amountCents: number;
}

/** Un écart d'inventaire valorisé, signé. */
export interface FolieShopStockCountGapValueView {
  readonly binId: string;
  readonly binCode: string;
  readonly sku: string;
  readonly delta: number;
  readonly valueMillicents: string;
  /** L'article n'a jamais eu de coût : son zéro veut dire « inconnu ». */
  readonly unvalued: boolean;
  readonly article: FolieShopArticleLabelView | null;
}

/** `GET …/stock-value/counts/:id`. */
export interface FolieShopStockCountValueView {
  readonly id: string;
  readonly reference: string;
  readonly location: FolieShopNamedStockLocation;
  readonly status: FolieShopStockCountStatus;
  readonly finishedAt: string | null;
  readonly gaps: readonly FolieShopStockCountGapValueView[];
  /** La somme des valeurs absolues : ce que le seuil compare. */
  readonly absoluteMillicents: string;
}

/** `GET …/stock-value/write-offs/:id`. */
export interface FolieShopWriteOffValueView extends Omit<FolieShopWriteOffView, "lines"> {
  readonly lines: readonly (FolieShopWriteOffLineView & { readonly valueMillicents: string })[];
  readonly totalMillicents: string;
}

/**
 * `POST …/stock-value/counts/:id/send-back` et
 * `POST …/stock-value/write-offs/:id/reject` : 500 caractères au plus.
 */
export interface RefuseFolieShopApprovalPayload {
  readonly reason: string;
}
