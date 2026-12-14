import type { Collection } from "../entities/collection.js";

/** Le port d'**écriture** de la collection : il rend l'agrégat et le reprend en entier. */
export abstract class CollectionRepository {
  /**
   * La collection, supprimées comprises (c'est l'agrégat qui les refuse), ou
   * `null`. Ses produits supprimés n'y sont plus : ils ont cessé de compter.
   *
   * Appelé dans l'unité de travail du geste, il **verrouille la ligne** de la
   * collection jusqu'à la fin de la transaction : deux ajouts simultanés se
   * suivent, et le second voit le produit du premier.
   */
  abstract load(id: string): Promise<Collection | null>;

  /**
   * Écrit la collection, ses produits dans l'ordre, et chacune de ses adresses.
   *
   * @throws {CollectionSlugTakenError} la base refuse une adresse prise entre
   *         la vérification du geste et l'écriture.
   */
  abstract save(collection: Collection): Promise<void>;
}
