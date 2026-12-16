import type { FolieShopArticleLabelView } from "./article-label.js";
import type { FolieShopListedStatus, FolieShopLocalizedText } from "./catalogue-text.js";

/**
 * Le stock de la Folie Shop, tel que les routes `/folie-shop/admin/stock/…` le
 * rendent (`documentation/folie-shop/plan-stock.md`, § 5.1 à § 5.5, § 12) :
 * des pièces et des dates, jamais une valeur — l'argent est sous un autre
 * droit, `folie_shop_stock_value`, par d'autres routes.
 */

/** Ce qu'est un emplacement : un entrepôt, un point de vente, ou un lieu technique. */
export type FolieShopStockLocationKind = "warehouse" | "shop" | "online" | "quarantine" | "transit";

/** Une adresse d'un emplacement. `founding` : celle de sa naissance, qui ne s'archive pas. */
export interface FolieShopStockBinView {
  readonly id: string;
  readonly code: string;
  readonly founding: boolean;
  readonly status: FolieShopListedStatus;
}

/** `GET …/stock/locations` et `GET …/stock/locations/:id`. */
export interface FolieShopStockLocationView {
  readonly id: string;
  readonly kind: FolieShopStockLocationKind;
  readonly name: string;
  /** L'entrepôt hôte d'un en-ligne ou d'une quarantaine ; `null` pour les autres. */
  readonly hostedInId: string | null;
  readonly status: FolieShopListedStatus;
  /** Par code ; vide pour un en-ligne, qui range sur les adresses de son entrepôt. */
  readonly bins: readonly FolieShopStockBinView[];
}

/** `POST …/stock/locations` : un entrepôt ou une boutique. */
export interface OpenFolieShopPhysicalLocationPayload {
  readonly kind: "warehouse" | "shop";
  readonly name: string;
}

/** `POST …/stock/locations/online` et `…/quarantine` : hébergés par un entrepôt. */
export interface OpenFolieShopHostedLocationPayload {
  readonly name: string;
  readonly hostId: string;
}

/** `POST …/stock/locations/transit`. */
export interface OpenFolieShopTransitPayload {
  readonly name: string;
}

/** `PATCH …/stock/locations/:id/name`. */
export interface RenameFolieShopStockLocationPayload {
  readonly name: string;
}

/** `POST …/stock/locations/:id/bins`. */
export interface AddFolieShopStockBinPayload {
  readonly code: string;
}

/** Des pièces posées à une adresse. */
export interface FolieShopBinHoldingView {
  readonly binId: string;
  readonly binCode: string;
  readonly quantity: number;
}

/** `GET …/stock/locations/:id/items` : un SKU à un emplacement, et ses adresses. */
export interface FolieShopStockWithBinsView {
  readonly sku: string;
  readonly locationId: string;
  readonly locationName: string;
  readonly locationKind: FolieShopStockLocationKind;
  /** Les pièces présentes. */
  readonly onHand: number;
  /** Les pièces promises par une réservation vivante. */
  readonly reserved: number;
  /** `onHand − reserved`, calculé par le serveur ; pour un kit virtuel, ce que ses composants permettent. */
  readonly available: number;
  /** Vrai pour un kit virtuel : aucune pièce à ce SKU, donc ni physique, ni réservé, ni adresse. */
  readonly computed: boolean;
  readonly bins: readonly FolieShopBinHoldingView[];
  /** `null` : le catalogue ne connaît pas ce SKU. Absent des emplacements de `…/stock/items/:sku`. */
  readonly article?: FolieShopArticleLabelView | null;
}

/** `GET …/stock/articles/by-code?code=A&code=B` : 200 codes au plus, une réponse par code. */
export interface FolieShopArticleCodeView {
  readonly code: string;
  /** `false` : aucun article ne porte ce code. */
  readonly known: boolean;
  readonly sku: string | null;
  readonly article: FolieShopArticleLabelView | null;
}

/** `GET …/stock/articles/labels?sku=A&sku=B` : 200 SKU au plus, ce qui s'imprime sur l'étiquette de chacun. */
export interface FolieShopArticlePrintLabelView {
  readonly sku: string;
  /** `null` : le catalogue ne connaît pas ce SKU. */
  readonly article: FolieShopArticleLabelView | null;
  /** Le code-barres du fabricant, tel que saisi (8, 12, 13 ou 14 chiffres) ; `null` : aucun. */
  readonly gtin: string | null;
  /** Le prix de vente TTC, en centimes ; `null` : pas encore de prix. */
  readonly priceCents: number | null;
}

/** D'où viennent les pièces attendues. */
export interface FolieShopIncomingSourceView {
  readonly kind: "shipment" | "order" | "transfer";
  readonly id: string;
  readonly reference: string;
}

/** Des pièces d'un SKU attendues à un emplacement. */
export interface FolieShopIncomingStockView {
  readonly sku: string;
  readonly locationId: string;
  readonly pieces: number;
  /** Le jour de Paris attendu (`AAAA-MM-JJ`) ; passé, l'arrivée est en retard. */
  readonly expectedOn: string;
  readonly source: FolieShopIncomingSourceView;
}

/** `GET …/stock/items/:sku`. Un SKU inconnu rend des listes vides, pas un refus. */
export interface FolieShopItemStockView {
  readonly sku: string;
  readonly locations: readonly FolieShopStockWithBinsView[];
  readonly incoming: readonly FolieShopIncomingStockView[];
  /** `null` : le catalogue ne connaît pas ce SKU. */
  readonly article: FolieShopArticleLabelView | null;
}

/** `GET …/stock/catalogue/archived-products` : ce qui reste d'un produit archivé. */
export interface FolieShopArchivedProductStockView {
  readonly sku: string;
  readonly productId: string;
  readonly productName: FolieShopLocalizedText;
  readonly pieces: number;
}

/** `GET …/stock/catalogue/without-stock` : une déclinaison active sans une pièce. */
export interface FolieShopVariantWithoutStockView {
  readonly sku: string;
  readonly productId: string;
  readonly productName: FolieShopLocalizedText;
  /** Le produit est en ligne ; sinon, encore en préparation. */
  readonly productPublished: boolean;
}
