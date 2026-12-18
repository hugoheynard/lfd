import type { ServedProductTally } from "../dormant/dormant-products.js";

/** Le catalogue servi, et la dernière commande de chaque article. */
export abstract class DormantProductsReader {
  /**
   * Chaque article servi (non retiré, hors opérations), avec le jour de sa
   * dernière commande du périmètre du CA jusqu'à `today` (jour de Paris),
   * sans borne de début.
   */
  abstract servedProducts(today: string): Promise<readonly ServedProductTally[]>;
}
