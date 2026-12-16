import type { ShelfBook } from "../shelf-book.js";

/**
 * **Ce que le système croit sur les étagères** d'un emplacement
 * (`plan-stock.md`, § 5.8) : le solde de chacun de ceux qui la partagent, et
 * ce qu'un transfert préparé en a déjà sorti. En **une instruction** : deux
 * lectures laisseraient un départ passer entre le solde et le carton, et les
 * mêmes pièces compteraient deux fois.
 */
export abstract class ShelfReader {
  /**
   * @param ownerId l'emplacement à qui sont les adresses (jamais l'en-ligne).
   * @param skus absent : tous.
   */
  abstract at(ownerId: string, skus?: readonly string[]): Promise<ShelfBook>;
}
