import type { FolieShopArticleLabelView } from "./article-label.js";

/**
 * Les retours clients de la Folie Shop
 * (`documentation/folie-shop/plan-stock.md`, § 7.3). Des pièces sous
 * `folie_shop_stock` ; ce qu'elles valent est à part, sous
 * `folie_shop_stock_value`.
 */

/** Remise en vente, mise en quarantaine, ou absente du colis. */
export type FolieShopReturnVerdict = "restocked" | "damaged" | "lost";

export interface FolieShopCustomerReturnLineView {
  readonly sku: string;
  readonly verdict: FolieShopReturnVerdict;
  readonly quantity: number;
  /** Où les pièces sont rentrées ; `null` : perdues, elles ne rentrent nulle part. */
  readonly locationId: string | null;
  /** `null` : le catalogue ne connaît pas ce SKU. */
  readonly article: FolieShopArticleLabelView | null;
}

/** `GET …/stock/customer-returns?orderLineRef=` (les 200 derniers) et `GET …/stock/customer-returns/:id`. */
export interface FolieShopCustomerReturnView {
  readonly id: string;
  /** « RC-2026-0001 ». */
  readonly reference: string;
  /** La ligne de commande, telle que la boutique en ligne la nomme. */
  readonly orderLineRef: string;
  readonly warehouse: { readonly id: string; readonly name: string };
  readonly receivedBy: string;
  readonly receivedAt: string;
  readonly lines: readonly FolieShopCustomerReturnLineView[];
}

/** `POST …/stock/customer-returns`, sous la clé d'intention. */
export interface RecordFolieShopCustomerReturnPayload {
  readonly orderLineRef: string;
  readonly warehouseId: string;
  /** Où ranger les pièces remises en vente ; `null` : l'adresse de naissance de l'entrepôt. */
  readonly binId: string | null;
  /** 200 au plus ; un article n'a qu'une ligne par verdict. */
  readonly pieces: readonly {
    readonly sku: string;
    readonly verdict: FolieShopReturnVerdict;
    readonly quantity: number;
  }[];
}

/** `GET …/stock-value/customer-returns/:id`, en millicentimes écrits en texte. */
export interface FolieShopCustomerReturnValueView {
  readonly id: string;
  readonly reference: string;
  readonly valueMillicents: string;
  /** Par article et par emplacement ; une pièce perdue n'y est pas. */
  readonly lines: readonly {
    readonly sku: string;
    readonly locationId: string;
    readonly quantity: number;
    readonly valueMillicents: string;
  }[];
}
