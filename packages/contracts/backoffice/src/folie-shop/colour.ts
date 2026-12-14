import type { FolieShopListedStatus, FolieShopLocalizedText } from "./catalogue-text.js";

/**
 * Les couleurs de la Folie Shop, telles que les routes
 * `/folie-shop/admin/colours` les rendent (`documentation/folie-shop/plan-catalogue.md`, § 5.2).
 */
export interface FolieShopColourView {
  readonly id: string;
  readonly name: FolieShopLocalizedText;
  /** `#RRGGBB`, en majuscules. */
  readonly hex: string;
  readonly status: FolieShopListedStatus;
}
