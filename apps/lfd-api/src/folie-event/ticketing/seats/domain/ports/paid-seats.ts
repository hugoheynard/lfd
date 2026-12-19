import type { ReturnedLine, SeatClaim } from "../seat-claim.js";

/**
 * **La jauge, au paiement** (`plan-e4.md`, § 5.3 et § 5.5) : ce que seul un
 * encaissement écrit. Un port à part de {@link SeatStock} (ISP) : l'inscription
 * et l'offre ne paient rien. À appeler dans la transaction de l'appelant, après
 * ses prises (la séance, puis les tarifs par identifiant).
 */
export abstract class PaidSeats {
  /**
   * Le rang de l'échelle monte : `sold += n`, `high_water = GREATEST(high_water,
   * sold + n)`, tarif par tarif dans l'ordre de l'identifiant. Seul un paiement
   * fait monter le palier (le cliquet, § 3 question 6).
   */
  abstract recordSold(legalEntityId: string, lines: readonly ReturnedLine[]): Promise<void>;

  /**
   * Reprend les places de gardes rendues, **toutes ou aucune** (§ 5.3, le
   * paiement tardif) : les lignes de la jauge verrouillées dans l'ordre (les
   * séances, puis les tarifs par identifiant), la capacité et les quotas
   * vérifiés, puis écrites. Rien n'est pris si une seule séance ou un seul
   * tarif manque de place.
   *
   * @returns `false` : pas assez de place, rien n'a été pris.
   */
  abstract retake(claims: readonly SeatClaim[]): Promise<boolean>;

  /**
   * Reprend des places SANS condition de jauge ni de quota : un paiement tardif
   * sur un événement qui dépasse la jauge plutôt que de rembourser (§ 5.3,
   * `overbook`). `taken` peut alors dépasser la capacité ; la prise suivante,
   * conditionnelle, est refusée.
   */
  abstract takeBeyondCapacity(claims: readonly SeatClaim[]): Promise<void>;
}
