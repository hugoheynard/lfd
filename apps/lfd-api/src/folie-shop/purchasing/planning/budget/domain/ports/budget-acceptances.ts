import type { BudgetAcceptance } from "../entities/budget-acceptance.js";

/** Le port des accords sur le budget, en ajout seulement (`plan-stock.md`, § 10.3 bis). */
export abstract class BudgetAcceptances {
  /** Le dernier accord donné sur cette commande ; `null` : aucun. */
  abstract latestFor(orderId: string): Promise<BudgetAcceptance | null>;

  /** Un accord s'ajoute, il ne se corrige pas : le suivant le remplace. */
  abstract record(acceptance: BudgetAcceptance): Promise<void>;
}
