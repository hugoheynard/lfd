import type { FolieShopArticleLabelView } from "./article-label.js";
import type { FolieShopStockLocationKind } from "./stock.js";

/**
 * Les inventaires de la Folie Shop (`documentation/folie-shop/plan-stock.md`,
 * § 5.8), tels que `/folie-shop/admin/stock/counts` les rend : des pièces,
 * aucune valeur. Ce qu'ils valent est dans `stock-approval.ts`.
 */

export type FolieShopStockCountStatus = "counting" | "pending_approval" | "validated" | "cancelled";

/** Un emplacement, nommé. */
export interface FolieShopNamedStockLocation {
  readonly id: string;
  readonly name: string;
  readonly kind: FolieShopStockLocationKind;
}

/** Ce qu'on compte : tout l'emplacement, des articles, ou des adresses. */
export type FolieShopStockCountScope =
  | { readonly kind: "all" }
  | { readonly kind: "items"; readonly skus: readonly string[] }
  | { readonly kind: "bins"; readonly binIds: readonly string[] };

/** `GET …/stock/counts?status=` : 200 au plus, les derniers ouverts d'abord. */
export interface FolieShopStockCountSummaryView {
  readonly id: string;
  readonly reference: string;
  readonly location: FolieShopNamedStockLocation;
  readonly scope: FolieShopStockCountScope["kind"];
  readonly status: FolieShopStockCountStatus;
  readonly lines: number;
  readonly countedLines: number;
  readonly openedAt: string;
  readonly finishedAt: string | null;
  readonly validatedAt: string | null;
}

/** Un article à une adresse. */
export interface FolieShopStockCountLineView {
  readonly binId: string;
  readonly binCode: string;
  readonly sku: string;
  /** Le stock connu à l'ouverture : pour l'écran, l'écart ne s'en déduit pas. */
  readonly expected: number;
  /** `null` : pas encore compté. */
  readonly counted: number | null;
  /** Le compté moins le stock connu **au moment du comptage** ; `null` : pas compté. */
  readonly gap: number | null;
  /** Du stock a bougé pendant le comptage : la ligne se recompte depuis zéro. */
  readonly toRecount: boolean;
  /**
   * Pourquoi : entre deux lectures, ou depuis une lecture faite sans réseau.
   * `null` : rien à recompter.
   */
  readonly recountReason: "moved_between_readings" | "moved_since_reading" | null;
  /** `null` : le catalogue ne connaît pas ce SKU. */
  readonly article: FolieShopArticleLabelView | null;
}

/** Une lecture dont le code ne désigne aucun article. */
export interface FolieShopStockCountSetAsideView {
  readonly entryId: string;
  readonly binId: string;
  readonly code: string;
}

/** Ce qu'une personne y a fait : chacun de ces gestes lui refuse l'approbation. */
export interface FolieShopStockCountParticipantView {
  readonly staffUserId: string;
  readonly role: "opened" | "counted" | "finished";
}

/** `GET …/stock/counts/:id`. */
export interface FolieShopStockCountView {
  readonly id: string;
  readonly reference: string;
  readonly location: FolieShopNamedStockLocation;
  readonly scope: FolieShopStockCountScope;
  readonly status: FolieShopStockCountStatus;
  readonly openedAt: string;
  readonly finishedAt: string | null;
  readonly validatedAt: string | null;
  readonly cancelledAt: string | null;
  /** Pourquoi il a été renvoyé au comptage la dernière fois. */
  readonly sendBackReason: string | null;
  readonly lines: readonly FolieShopStockCountLineView[];
  readonly setAside: readonly FolieShopStockCountSetAsideView[];
  readonly participants: readonly FolieShopStockCountParticipantView[];
  /** `null` : pas approuvé, ou sous le seuil. */
  readonly approvedBy: string | null;
  /** Les promesses que sa validation a relâchées, par leur nom. */
  readonly releasedHolders: readonly string[];
}

/** `POST …/stock/counts`. 500 articles ou adresses au plus. */
export interface OpenFolieShopStockCountPayload {
  readonly locationId: string;
  readonly scope: FolieShopStockCountScope;
}

/** `POST …/stock/counts/:id/scans` : 500 lectures au plus, dans l'ordre. */
export interface RecordFolieShopStockCountScansPayload {
  readonly scans: readonly {
    readonly scanId: string;
    readonly binId: string;
    readonly code: string;
    /** Depuis combien de secondes entières la pièce a été lue : une semaine au plus. */
    readonly ageSeconds?: number;
  }[];
}

/**
 * `POST …/stock/counts/:id/recount`. `entryId` est tiré au poste : renvoyé, le
 * geste ne se rejoue pas.
 */
export interface RecountFolieShopStockLinePayload {
  readonly entryId: string;
  readonly binId: string;
  readonly sku: string;
}

/** `POST …/stock/counts/:id/counted` : le compté remplace ce que les lectures ont donné. */
export interface SetFolieShopCountedLinePayload extends RecountFolieShopStockLinePayload {
  readonly counted: number;
}

/** `POST …/stock/counts/:id/finish`. Vrai : ce qui n'est pas compté vaut zéro. */
export interface FinishFolieShopStockCountPayload {
  readonly missingIsAbsent: boolean;
}
