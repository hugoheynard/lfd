import type { DepartingQuantity } from "../../../orders/domain/entities/shortfall-decision.js";
import type { DepartingGesture } from "../../../orders/domain/value-objects/departing-gesture.js";

/**
 * **Une correction du livré d'une commande**, telle que les bons de livraison
 * la publient (`delivery_note_correction`) : la fiche commande la montre à
 * l'équipe, le bon rectifié en dit le jour. Le motif est un mot de l'équipe :
 * le papier du client ne l'imprime pas.
 */
export interface OrderCorrectionRecord {
  readonly orderId: string;
  /** Le motif en toutes lettres — libellé, puis le texte saisi s'il y en a un. */
  readonly reason: string;
  readonly recordedAt: Date;
  readonly recordedByStaffId: string;
  /** La proposition validée qui l'a écrite — opaque. */
  readonly proposalId: string;
  /** Elle vaut encore : aucune correction plus récente ne l'a remplacée. */
  readonly current: boolean;
  /**
   * Ce qui est vraiment parti selon elle, `[{ sku, quantity }]` : chaque
   * article de la commande, une fois ; des grammes pour un article au poids.
   */
  readonly departing: readonly DepartingQuantity[];
  /**
   * Les gestes commerciaux qu'elle pose sur le bon, par rang, leurs articles
   * comptés dans `departing`. Absent : aucun.
   */
  readonly gestures?: readonly DepartingGesture[];
}

/**
 * Port de **lecture** des corrections du livré de ces commandes, par ordre
 * d'écriture — remplacées comprises. Une seule lecture par lot. Séparé de
 * l'écriture (`DeliveredCorrectionRepository`, ISP).
 */
export abstract class OrderCorrectionsReader {
  abstract correctionsOf(orderIds: readonly string[]): Promise<readonly OrderCorrectionRecord[]>;
}

/** Aucune correction : rien à dire de plus. */
export class NoOrderCorrections extends OrderCorrectionsReader {
  correctionsOf(): Promise<readonly OrderCorrectionRecord[]> {
    return Promise.resolve([]);
  }
}
