import {
  CollectionProductDeletedError,
  InvalidCollectionPositionError,
  ProductAlreadyInCollectionError,
  ProductNotInCollectionError,
} from "../errors/collection-errors.js";
import type { CollectionProductFacts } from "../ports/collection-products.js";

/**
 * Insère `product` dans `list` à `position` (0 : en tête ; absente : en
 * dernier). Pur : la collection applique le résultat.
 *
 * @throws {CollectionProductDeletedError} un produit supprimé.
 * @throws {ProductAlreadyInCollectionError} il y est déjà.
 * @throws {InvalidCollectionPositionError} une place hors de la liste.
 */
export function withProduct(
  list: readonly string[],
  product: CollectionProductFacts,
  position: number | undefined,
  collectionName: string,
): { readonly list: readonly string[]; readonly at: number } {
  if (product.status === "deleted") {
    throw new CollectionProductDeletedError(product.name);
  }
  if (list.includes(product.id)) {
    throw new ProductAlreadyInCollectionError(product.name, collectionName);
  }
  const at = position ?? list.length;
  if (!Number.isInteger(at) || at < 0 || at > list.length) {
    throw new InvalidCollectionPositionError(at, list.length);
  }
  return { list: [...list.slice(0, at), product.id, ...list.slice(at)], at };
}

/** @throws {ProductNotInCollectionError} il n'y est pas. */
export function withoutProduct(
  list: readonly string[],
  productId: string,
  collectionName: string,
): readonly string[] {
  if (!list.includes(productId)) {
    throw new ProductNotInCollectionError(productId, collectionName);
  }
  return list.filter((id) => id !== productId);
}
