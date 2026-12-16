import type { FolieShopArticleLabelView } from "./article-label.js";

/**
 * Les retours au fournisseur de la Folie Shop
 * (`documentation/folie-shop/plan-stock.md`, § 4.8). Les routes
 * `/folie-shop/admin/purchasing/supplier-returns…` ne rendent que des pièces ;
 * la valeur sortie et l'avoir sont à part, sous
 * `/folie-shop/admin/purchasing/supplier-return-values/:id` et le droit
 * `folie_shop_stock_value`.
 */

export type FolieShopSupplierReturnStatus = "draft" | "shipped" | "settled" | "cancelled";

/** Un défaut, une erreur de taille ou de couleur, un surplus. */
export type FolieShopSupplierReturnReason = "defect" | "wrong_item" | "surplus";

/** `GET …/supplier-returns?status=` : `draft` par défaut, le plus récent d'abord. */
export interface FolieShopSupplierReturnSummaryView {
  readonly id: string;
  readonly reference: string;
  readonly supplierId: string;
  readonly supplierName: string;
  /** La commande d'origine ; `null` : on ne la connaît pas. */
  readonly orderId: string | null;
  readonly orderReference: string | null;
  readonly status: FolieShopSupplierReturnStatus;
  readonly draftedAt: string;
  readonly shippedAt: string | null;
  readonly settledAt: string | null;
  readonly outcome: "credited" | "refused" | null;
  readonly pieces: number;
}

/** Ce qui désigne une ligne, et le corps de `POST …/supplier-returns/:id/lines/remove`. */
export interface FolieShopSupplierReturnLineKey {
  readonly sku: string;
  readonly locationId: string;
  readonly binId: string;
}

/** Le nom et le code sont ceux du moment où la ligne a été écrite. */
export interface FolieShopSupplierReturnLineView extends FolieShopSupplierReturnLineKey {
  readonly position: number;
  readonly locationName: string;
  readonly binCode: string;
  readonly pieces: number;
  readonly reason: FolieShopSupplierReturnReason;
  /** `null` : le catalogue ne connaît pas ce SKU. */
  readonly article: FolieShopArticleLabelView | null;
}

/** `GET …/supplier-returns/:id`. */
export interface FolieShopSupplierReturnView extends FolieShopSupplierReturnSummaryView {
  readonly cancelledAt: string | null;
  readonly refusalReason: string | null;
  /** Le numéro et le jour de l'avoir, sans son montant. */
  readonly credit: { readonly number: string; readonly issuedOn: string } | null;
  readonly lines: readonly FolieShopSupplierReturnLineView[];
}

/** `POST …/supplier-returns`. */
export interface DraftFolieShopSupplierReturnPayload {
  readonly supplierId: string;
  readonly orderId: string | null;
}

/** `PUT …/supplier-returns/:id/lines` : une seule ligne par article et par adresse. */
export interface SetFolieShopSupplierReturnLinePayload extends FolieShopSupplierReturnLineKey {
  readonly pieces: number;
  readonly reason: FolieShopSupplierReturnReason;
}

/** `POST …/supplier-returns/:id/refuse`. */
export interface RefuseFolieShopSupplierReturnPayload {
  readonly reason: string;
}

/** Les millicentimes et les taux sont en texte : des entiers exacts, sans plafond. */
export interface FolieShopSupplierReturnLineValueView extends FolieShopSupplierReturnLineKey {
  readonly pieces: number;
  /** `null` tant que rien n'est parti. */
  readonly valueMillicents: string | null;
  readonly article: FolieShopArticleLabelView | null;
}

/** L'avoir, converti au taux figé. */
export interface FolieShopSupplierCreditView {
  readonly number: string;
  readonly issuedOn: string;
  readonly currencyCode: string;
  readonly currencyExponent: number;
  readonly amountMinor: number;
  /** Combien d'unités de la devise valent un euro, en millionièmes. */
  readonly perEuroMicros: string;
  readonly valueMillicents: string;
}

/** `GET …/supplier-return-values/:id`. */
export interface FolieShopSupplierReturnValueView {
  readonly returnId: string;
  readonly reference: string;
  readonly status: FolieShopSupplierReturnStatus;
  readonly lines: readonly FolieShopSupplierReturnLineValueView[];
  readonly shippedMillicents: string;
  readonly credit: FolieShopSupplierCreditView | null;
  /** Valeur sortie moins avoir : positif, une perte. `null` tant que le retour n'est pas soldé. */
  readonly varianceMillicents: string | null;
}

/** `POST …/supplier-return-values/:id/credit`. */
export interface CreditFolieShopSupplierReturnPayload {
  readonly number: string;
  readonly issuedOn: string;
  readonly currencyCode: string;
  /** Dans l'unité mineure de la devise. */
  readonly amountMinor: number;
  /** `1.0832` : combien d'unités valent un euro ; `null` pour un avoir en euros. */
  readonly perEuro: string | null;
}
