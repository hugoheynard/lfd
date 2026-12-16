import type { FolieShopBinHoldingView } from "./stock.js";

/**
 * Les deux gestes du stock de la Folie Shop qui ne voyagent pas : l'allocation
 * à la boutique en ligne et le rangement
 * (`documentation/folie-shop/plan-stock.md`, § 5.1, § 5.2, § 5.7). Des pièces,
 * aucun montant.
 */

/** `allocate` : de l'entrepôt à l'en-ligne qu'il héberge ; `deallocate` : l'inverse. */
export type FolieShopAllocationDirection = "allocate" | "deallocate";

/** `POST …/stock/allocations/proposal` : une lecture, rien ne s'écrit. */
export interface ProposeFolieShopAllocationPayload {
  readonly onlineLocationId: string;
  readonly direction: FolieShopAllocationDirection;
  readonly lines: readonly { readonly sku: string; readonly quantity: number }[];
}

/** La réponse de la proposition, une par ligne demandée. */
export interface FolieShopAllocationProposalLineView {
  readonly sku: string;
  readonly quantity: number;
  /** Le disponible d'où partent les pièces : au-delà, le geste est refusé. */
  readonly available: number;
  /** Leur somme est sous `quantity` quand le stock ne suffit pas. */
  readonly bins: readonly FolieShopBinHoldingView[];
}

/** `POST …/stock/allocations` : la proposition, telle quelle ou corrigée. */
export interface MoveFolieShopAllocationPayload {
  readonly onlineLocationId: string;
  readonly direction: FolieShopAllocationDirection;
  readonly lines: readonly {
    readonly binId: string;
    readonly sku: string;
    readonly quantity: number;
  }[];
}

/** Des pièces d'un SKU, d'une adresse à une autre du même emplacement. */
export interface FolieShopBinMoveLinePayload {
  readonly sku: string;
  readonly fromBinId: string;
  readonly toBinId: string;
  readonly quantity: number;
}

/** `POST …/stock/bin-moves`. */
export interface MoveFolieShopStockBinsPayload {
  readonly locationId: string;
  readonly lines: readonly FolieShopBinMoveLinePayload[];
}
