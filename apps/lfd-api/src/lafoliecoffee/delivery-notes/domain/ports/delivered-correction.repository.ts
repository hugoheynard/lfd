import type { DeliveredCorrection } from "../entities/delivered-correction.js";

/**
 * Port d'**écriture** du livré corrigé (`plan-pointage-avant-facture.md`,
 * § 34) : il prend et rend l'agrégat. L'adaptateur rejoint l'unité de travail
 * de l'appelant, qui tient déjà le verrou de la commande.
 */
export abstract class DeliveredCorrectionRepository {
  /** La correction vivante de la commande, ou `null`. */
  abstract liveOf(orderId: string): Promise<DeliveredCorrection | null>;

  /**
   * Écrit la correction neuve. `replaced` — l'ancienne, déjà marquée par
   * l'agrégat — reçoit son instant de remplacement AVANT l'insertion : l'index
   * unique partiel ne voit jamais deux corrections vivantes.
   *
   * @throws {TechnicalError} l'ancienne n'était plus vivante en base.
   */
  abstract save(
    correction: DeliveredCorrection,
    replaced: DeliveredCorrection | null,
  ): Promise<void>;
}
