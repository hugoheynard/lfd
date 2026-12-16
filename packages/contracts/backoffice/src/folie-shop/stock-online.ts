import type { FolieShopArticleLabelView } from "./article-label.js";

/**
 * Ce que le stock de la Folie Shop ouvre à la boutique en ligne
 * (`documentation/folie-shop/plan-stock.md`, § 7.2, § 7.4), sous le droit
 * `folie_shop_stock` : des pièces et des dates, aucun montant.
 */

/** `PUT …/stock/web-sources/:locationId` : le réglage entier d'une boutique. */
export interface FolieShopWebSourceSettings {
  /** Commander en ligne, retirer ici. */
  readonly pickup: boolean;
  /** Une commande en ligne peut partir d'ici. */
  readonly shipping: boolean;
  /** L'ordre d'essai entre boutiques, la plus petite d'abord : de 1 à 1 000. */
  readonly priority: number;
  /** Par article, les pièces que la vente en ligne ne voit jamais : de 0 à 10 000. */
  readonly safetyStock: number;
}

/** `GET …/stock/web-sources` : chaque boutique en service, réglée ou non, par nom. */
export interface FolieShopWebSourceView extends FolieShopWebSourceSettings {
  readonly locationId: string;
  readonly locationName: string;
}

/** `GET …/stock/preorder-quotas` : un contingent ouvert, face à ce qui arrive. */
export interface FolieShopPreorderQuotaView {
  /** Un emplacement en ligne. */
  readonly locationId: string;
  readonly locationName: string;
  /** L'entrepôt qui l'héberge : c'est là que les pièces arrivent. */
  readonly warehouse: { readonly id: string; readonly name: string };
  readonly sku: string;
  /** Le plafond, pièces déjà précommandées comprises. */
  readonly cap: number;
  /** Les pièces déjà précommandées : la somme de `waiting`. */
  readonly reserved: number;
  /** Les lignes de commande qui attendent, par ordre d'arrivée. */
  readonly waiting: readonly { readonly orderLineRef: string; readonly pieces: number }[];
  /** Ce que les achats font arriver à l'entrepôt. */
  readonly incoming: number;
  /** Le premier jour d'arrivée prévu, `AAAA-MM-JJ` ; `null` : rien n'arrive plus. */
  readonly expectedOn: string | null;
  /** Le plafond dépasse ce qui arrive. */
  readonly overpromised: boolean;
  /** `null` : le catalogue ne connaît pas ce SKU. */
  readonly article: FolieShopArticleLabelView | null;
}

/** `PUT …/stock/preorder-quotas/:locationId/:sku` : ouvre, relève ou baisse. */
export interface SetFolieShopPreorderCapPayload {
  /** Pièces déjà précommandées comprises ; au moins 1. */
  readonly cap: number;
}
