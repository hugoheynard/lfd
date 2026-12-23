import type { SeatReturn } from "../seat-claim.js";

/**
 * **Verrouiller la jauge avant d'annuler des billets** (`plan-e5.md`, § 6.0) :
 * les séances, puis les tarifs, chacun dans l'ordre de son identifiant. Un
 * paiement qui revend un billet prend la jauge puis l'ancien billet ; l'équipe
 * qui annule ce billet prend donc la jauge d'abord, elle aussi. Un port à part
 * de `SeatStock` (ISP) : rendre une place ne le demande pas.
 */
export abstract class SeatStockLocks {
  /** Dans la transaction de l'appelant, jusqu'à sa fin. */
  abstract lock(returned: readonly SeatReturn[]): Promise<void>;
}
