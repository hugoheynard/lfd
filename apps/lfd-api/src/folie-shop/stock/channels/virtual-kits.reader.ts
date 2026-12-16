/** Un composant d'un kit, et combien il en faut pour UN kit. */
export interface VirtualKitComponent {
  readonly sku: string;
  readonly quantity: number;
}

/**
 * **Lesquels de ces SKU sont des kits virtuels en service**
 * (`plan-stock.md`, § 7.5) : sans pièce ni valeur à eux, ils ne se commandent
 * pas à un fournisseur ; seuls leurs composants s'achètent.
 */
export abstract class VirtualKitsReader {
  /** Le contenu de chacun, par SKU du kit ; un article ordinaire n'a pas d'entrée. */
  abstract among(
    skus: readonly string[],
  ): Promise<ReadonlyMap<string, readonly VirtualKitComponent[]>>;
}
