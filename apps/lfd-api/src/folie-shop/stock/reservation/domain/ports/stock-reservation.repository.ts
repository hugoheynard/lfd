import type { StockReservation, StockReservationHolder } from "../entities/stock-reservation.js";

/**
 * Ce que la pose teste en plus du réservé : rien, ou le stock de sécurité
 * qu'une boutique ouverte au web garde hors de portée d'une commande en
 * ligne (`plan-stock.md`, § 5.3, § 7.4).
 */
export type ReservationAudience = "internal" | "web";

/** La clé d'une ligne de solde à l'emplacement. */
export interface AllocationKey {
  readonly locationId: string;
  readonly itemRef: string;
  readonly lotRef: string;
}

/**
 * Le port d'écriture des **réservations** (`plan-stock.md`, § 5.4).
 *
 * Les deux écritures se jouent sur une ligne, jamais par une lecture suivie
 * d'une écriture :
 *
 * - `place` augmente le réservé de l'emplacement par un `UPDATE`
 *   conditionnel (`on_hand − reserved [− sécurité web] >= quantité`) et, s'il
 *   passe, inscrit la réservation. Deux paniers sur la dernière pièce : un
 *   seul passe.
 * - `settle` écrit la transition de l'agrégat **à condition** que la ligne
 *   soit encore `live`, et ne baisse le réservé que si elle l'a touchée.
 *
 * Ces deux écritures sont des projections conditionnées en base, pas des
 * écritures de colonne : l'agrégat a déjà décidé, la condition ne départage
 * que deux gestes qui se croisent. À appeler dans une unité de travail.
 */
export abstract class StockReservationRepository {
  /** Les réservations `live` du détenteur, dans l'ordre des verrous (article, lot, emplacement, id). */
  abstract liveOf(holder: StockReservationHolder): Promise<readonly StockReservation[]>;

  /** Les réservations `live` et échues à cette ligne de solde, par id. */
  abstract dueAt(key: AllocationKey, now: Date): Promise<readonly StockReservation[]>;

  abstract load(id: string): Promise<StockReservation | null>;

  /** @returns `null` si la réservation est posée, sinon le disponible qui l'a refusée. */
  abstract place(
    reservation: StockReservation,
    audience: ReservationAudience,
  ): Promise<number | null>;

  /** @returns `false` si une autre transition a gagné : rien n'a été écrit. */
  abstract settle(reservation: StockReservation): Promise<boolean>;
}
