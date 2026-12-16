import type { LastOrderPlace, PackOffer } from "../ports/sourcing.reader.js";

/** Un fournisseur en service, et ses jours de fabrication puis de transport. */
export interface KnownSupplier {
  readonly id: string;
  readonly name: string;
  readonly leadDays: number;
}

export interface KnownWarehouse {
  readonly id: string;
  readonly name: string;
}

/** D'où vient un article et où il va ; `null` : les achats ne le savent pas. */
export interface ArticleSource {
  readonly supplier: KnownSupplier | null;
  readonly warehouse: KnownWarehouse | null;
}

/** Ce que les achats savent, une fois lu. */
export interface Sourcing {
  readonly lastOrders: ReadonlyMap<string, LastOrderPlace>;
  readonly packs: readonly PackOffer[];
  readonly suppliers: ReadonlyMap<string, KnownSupplier>;
  readonly warehouses: readonly KnownWarehouse[];
}

/**
 * **À qui commander cet article, et pour quel entrepôt** (`plan-stock.md`,
 * § 10.3) : comme la dernière fois. Jamais commandé, le fournisseur est celui
 * dont un carton le contient, s'il est seul ; l'entrepôt, celui de la société,
 * s'il est seul. Deux réponses possibles n'en font aucune : c'est l'équipe qui
 * choisit.
 */
export function sourceOf(sku: string, sourcing: Sourcing): ArticleSource {
  const last = sourcing.lastOrders.get(sku);
  const sellers = new Set(
    sourcing.packs
      .filter(({ lines }) => lines.some((line) => line.sku === sku))
      .map(({ supplierId }) => supplierId),
  );
  const supplierId = last?.supplierId ?? only([...sellers]);
  return {
    supplier: sourcing.suppliers.get(supplierId ?? "") ?? null,
    warehouse:
      sourcing.warehouses.find(({ id }) => id === last?.warehouseId) ?? only(sourcing.warehouses),
  };
}

function only<T>(values: readonly T[]): T | null {
  const [first] = values;
  return values.length === 1 && first !== undefined ? first : null;
}
