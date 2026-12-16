import type { StockSource } from "../../../channels/available-stock.reader.js";
import type { WebSourceSettings } from "../entities/web-source.js";

/** Une source ouverte, et les pièces qu'elle garde hors de portée du web. */
export interface SellingSource extends StockSource {
  readonly safetyStock: number;
}

/** Une boutique en service, et ce qu'elle ouvre. */
export interface ShopSource extends WebSourceSettings {
  readonly locationId: string;
  readonly locationName: string;
}

/** Un emplacement en ligne en service. */
export interface OnlinePlace {
  readonly id: string;
  readonly name: string;
}

/** Le port de lecture des sources (`plan-stock.md`, § 7.4). */
export abstract class SellingSourcesReader {
  /** Dans l'ordre d'essai : le stock du web, puis les boutiques ouvertes par priorité et par nom. */
  abstract open(): Promise<readonly SellingSource[]>;

  /** Toutes les boutiques en service, réglées ou non, par nom. */
  abstract shops(): Promise<readonly ShopSource[]>;

  /** L'en-ligne en service que cet entrepôt héberge ; `null` : aucun. */
  abstract onlineHostedBy(warehouseId: string): Promise<OnlinePlace | null>;
}
