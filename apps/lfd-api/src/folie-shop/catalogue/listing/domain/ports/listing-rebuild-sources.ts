/**
 * Ce que la reconstruction de la vitrine lit pour savoir quoi récrire : les
 * produits en ligne, et ceux qui ont encore des lignes (un produit sorti de
 * la boutique hors de tout geste ne doit pas y rester). Un port de lecture à
 * part de la projection (ISP) : seule la reconstruction en a besoin.
 */
export abstract class ListingRebuildSources {
  /** Sans doublon, dans un ordre stable. */
  abstract productIdsToReflect(): Promise<readonly string[]>;
}
