import type { ProductMediaRecord } from "../editorial-reader.js";
import { VariantVisualsReader, type VariantWithOwnVisuals } from "../variant-visuals.reader.js";

/** Des déclinaisons aux photos connues ; sans argument, toutes suivent leur fiche. */
export class FixedVariantVisuals extends VariantVisualsReader {
  constructor(private readonly own: readonly VariantWithOwnVisuals[] = []) {
    super();
  }

  ofProducts(productIds: readonly string[]): Promise<readonly VariantWithOwnVisuals[]> {
    return Promise.resolve(this.own.filter((entry) => productIds.includes(entry.productId)));
  }
}

/** Une image telle que la médiathèque la décrit, sans mesure. */
export function photo(role: string, url: string): ProductMediaRecord {
  return {
    role,
    url,
    name: "",
    alt: { fr: "" },
    width: null,
    height: null,
    bytes: null,
    contentType: null,
    focal: null,
  };
}
