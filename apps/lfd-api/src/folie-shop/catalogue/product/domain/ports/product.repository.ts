import type { Product } from "../entities/product.js";

/**
 * Le port d'**écriture** du produit : il rend l'agrégat, déclinaisons
 * comprises, et le reprend en entier. Aucune écriture ciblée
 * (`setVariantPrice(id, prix)`) : la règle vivrait alors dans l'appelant.
 */
export abstract class ProductRepository {
  /**
   * Le produit, supprimés compris (c'est l'agrégat qui les refuse), ou `null`.
   *
   * Appelé dans l'unité de travail du geste, il **verrouille la ligne** du
   * produit jusqu'à la fin de la transaction : deux gestes sur le même produit
   * se suivent, et le second voit les déclinaisons du premier — c'est ce qui
   * fait qu'une génération rejouée en même temps ne double rien.
   */
  abstract load(id: string): Promise<Product | null>;

  /**
   * Écrit le produit, ses axes, ses déclinaisons, et AJOUTE à l'historique
   * les prix posés par le geste.
   *
   * @throws {CombinationTakenError} la base refuse une combinaison tenue.
   * @throws {ProductWrittenElsewhereError} la base refuse un SKU ou une racine pris.
   */
  abstract save(product: Product): Promise<void>;
}
