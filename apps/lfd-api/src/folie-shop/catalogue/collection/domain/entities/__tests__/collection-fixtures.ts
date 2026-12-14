import type { CollectionProductFacts } from "../../ports/collection-products.js";
import { Collection } from "../collection.js";

/** Une collection « Nouveautés » neuve, vide et en service. */
export function collection(slug = "nouveautes", id = "col-1"): Collection {
  return Collection.declare({ id, name: { fr: "Nouveautés" }, slug });
}

/** Un produit tel que le port le rapporte ; brouillon par défaut. */
export function product(
  id: string,
  status: CollectionProductFacts["status"] = "draft",
): CollectionProductFacts {
  return { id, name: `Produit ${id}`, status };
}

/** Une collection qui porte déjà `ids`, dans cet ordre. */
export function filled(...ids: readonly string[]): Collection {
  const built = collection();
  for (const id of ids) {
    built.addProduct(product(id));
  }
  return built;
}
