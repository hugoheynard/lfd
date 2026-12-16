/** Où l'article a été commandé la dernière fois, à un fournisseur encore en service. */
export interface LastOrderPlace {
  readonly supplierId: string;
  readonly warehouseId: string;
}

/** Un carton en service, d'un fournisseur en service. */
export interface PackOffer {
  readonly packId: string;
  readonly supplierId: string;
  readonly reference: string;
  /** Par SKU. */
  readonly lines: readonly { readonly sku: string; readonly pieces: number }[];
}

/**
 * **Ce que les achats savent déjà d'où vient un article** (`plan-stock.md`,
 * § 4.2, § 10.3) : ses dernières commandes et les cartons qui le contiennent.
 * Par lot, une requête chacune.
 */
export abstract class SourcingReader {
  /** La dernière commande passée de chaque article ; jamais commandé, pas d'entrée. */
  abstract lastOrdersOf(skus: readonly string[]): Promise<ReadonlyMap<string, LastOrderPlace>>;

  /** Les cartons qui contiennent au moins un de ces articles, par référence. */
  abstract packsWith(skus: readonly string[]): Promise<readonly PackOffer[]>;
}
