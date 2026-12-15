import type { Supplier } from "../entities/supplier.js";

/** Le port d'**écriture** du fournisseur : il rend l'agrégat et le reprend en entier. */
export abstract class SupplierRepository {
  /**
   * Verrouille le fournisseur jusqu'à la fin de l'unité de travail du geste :
   * ce que le geste en lit (en service, sans commande ouverte) tient encore
   * quand il écrit.
   */
  abstract load(id: string): Promise<Supplier | null>;

  /** @throws {SupplierNameTakenError} la base refuse un nom déjà porté par un fournisseur en service. */
  abstract save(supplier: Supplier): Promise<void>;
}
