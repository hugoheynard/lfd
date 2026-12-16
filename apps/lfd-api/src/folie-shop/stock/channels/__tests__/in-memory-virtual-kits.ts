import { VirtualKitsReader, type VirtualKitComponent } from "../virtual-kits.reader.js";

/** Les kits virtuels en service, en mémoire ; vide par défaut. */
export class InMemoryVirtualKits extends VirtualKitsReader {
  readonly rows = new Map<string, readonly VirtualKitComponent[]>();

  /** `content` : combien de chaque composant pour un kit. */
  declare(kitSku: string, content: Readonly<Record<string, number>>): this {
    this.rows.set(
      kitSku,
      Object.entries(content).map(([sku, quantity]) => ({ sku, quantity })),
    );
    return this;
  }

  among(skus: readonly string[]): Promise<ReadonlyMap<string, readonly VirtualKitComponent[]>> {
    return Promise.resolve(new Map([...this.rows].filter(([sku]) => skus.includes(sku))));
  }
}
