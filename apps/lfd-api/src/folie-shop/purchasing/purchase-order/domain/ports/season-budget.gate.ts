import type { PurchaseOrder } from "../entities/purchase-order.js";

/**
 * **La commande tient-elle dans le budget de sa saison ?** (`plan-stock.md`,
 * § 10.3 bis) Un dépassement n'interdit rien : il demande un accord, donné à
 * part par une personne qui voit les montants. Ici, on vérifie qu'il existe et
 * qu'il couvre encore la situation.
 *
 * À appeler dans l'unité de travail du geste, APRÈS le verrou de la commande :
 * il prend celui de la saison.
 */
export abstract class SeasonBudgetGate {
  /**
   * @throws {SeasonBudgetExceededError} elle dépasse, et personne ne l'a accepté.
   * @throws {SeasonBudgetUnknownError} un taux de plan manque pour le dire, et personne ne l'a accepté.
   * @throws {BudgetAcceptanceOutdatedError} le dépassement a grandi depuis l'accord.
   * @throws {SeasonArchivedError} sa saison est archivée.
   */
  abstract clear(order: PurchaseOrder): Promise<void>;
}
