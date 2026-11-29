import type { OrderPointage } from "../entities/order-pointage.js";

/**
 * **Les pointages, en écriture** — l'agrégat entre et sort entier. Pointer
 * ajoute des lignes ; dépointer, ou la chute d'un pointage, range son retrait
 * (la seule écriture que la base admet sur une ligne existante).
 */
export abstract class OrderPointageRepository {
  /** Les pointages VIVANTS de ces commandes, au plus un par commande. */
  abstract liveOf(orderIds: readonly string[]): Promise<readonly OrderPointage[]>;

  /** Ajoute ces pointages neufs, dans l'unité de travail de l'appelant. */
  abstract add(pointages: readonly OrderPointage[]): Promise<void>;

  /** Range le retrait d'un pointage, dans l'unité de travail de l'appelant. */
  abstract saveRetraction(pointage: OrderPointage): Promise<void>;
}
