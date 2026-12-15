import type { Supplier } from "../entities/supplier.js";

/** Le port d'**écriture** du fournisseur : il rend l'agrégat et le reprend en entier. */
export abstract class SupplierRepository {
  abstract load(id: string): Promise<Supplier | null>;

  /** @throws {SupplierNameTakenError} la base refuse un nom déjà porté par un fournisseur en service. */
  abstract save(supplier: Supplier): Promise<void>;
}
