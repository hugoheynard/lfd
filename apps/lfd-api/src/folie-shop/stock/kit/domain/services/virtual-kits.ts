import { InvalidStockQuantityError } from "../../../ledger/domain/errors/ledger-errors.js";
import { STOCK_QUANTITY_MAX } from "../../../ledger/domain/stock-item-ref.js";
import type { KitComponent } from "../entities/kit-recipe.js";

/** Le contenu de chaque kit virtuel, par SKU du kit. */
export type VirtualKitContents = ReadonlyMap<string, readonly KitComponent[]>;

/**
 * **Combien de kits ses composants permettent** (`plan-stock.md`, § 7.5) : le
 * plus court décide, et un kit entamé n'en est pas un.
 *
 * @param availableOf le disponible d'un composant ; négatif ou nul, il n'y en a pas.
 */
export function kitsAvailable(
  components: readonly KitComponent[],
  availableOf: (sku: string) => number,
): number {
  return Math.max(
    0,
    Math.min(...components.map(({ sku, quantity }) => Math.floor(availableOf(sku) / quantity))),
  );
}

/**
 * Les pièces que demandent `count` kits.
 *
 * @throws {InvalidStockQuantityError} plus de pièces qu'un mouvement n'en porte.
 */
export function piecesFor(
  components: readonly KitComponent[],
  count: number,
): readonly KitComponent[] {
  return components.map(({ sku, quantity }) => {
    const pieces = quantity * count;
    if (pieces > STOCK_QUANTITY_MAX) {
      throw new InvalidStockQuantityError(sku, pieces);
    }
    return { sku, quantity: pieces };
  });
}
