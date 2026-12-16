import {
  VariantClassificationReader,
  type VariantClassification,
} from "../variant-classification.reader.js";

/** Un catalogue en mémoire ; il note chaque lot demandé, pour dire qu'on ne lit qu'une fois. */
export class KnownArticles extends VariantClassificationReader {
  readonly asked: (readonly string[])[] = [];
  private readonly rows = new Map<string, VariantClassification>();

  /** @param skus ceux que le catalogue connaît ; tout autre est inconnu. */
  constructor(...skus: readonly string[]) {
    super();
    for (const sku of skus) {
      this.rows.set(sku, classified(sku));
    }
  }

  classificationsOf(skus: readonly string[]): Promise<ReadonlyMap<string, VariantClassification>> {
    this.asked.push(skus);
    return Promise.resolve(new Map([...this.rows].filter(([sku]) => skus.includes(sku))));
  }
}

function classified(sku: string): VariantClassification {
  return {
    sku,
    productId: `p-${sku}`,
    productName: { fr: `Produit ${sku}` },
    categoryId: "cat",
    sizeId: "size-m",
    sizeCode: "M",
    colourId: "col-v",
    colourName: { fr: "Vert" },
    supplierName: null,
    supplierReference: null,
    active: true,
  };
}

/** Le nom que {@link KnownArticles} donne à un SKU qu'il connaît. */
export const labelOf = (sku: string) => ({
  productId: `p-${sku}`,
  productName: { fr: `Produit ${sku}` },
  sizeCode: "M",
  colourName: { fr: "Vert" },
});
