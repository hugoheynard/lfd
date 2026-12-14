import type { ListingRow } from "../listing-rows.js";

/**
 * Le port d'**écriture** de la vitrine filtrée (`plan-catalogue.md`, § 6.3).
 *
 * Une seule écriture : les lignes d'UN produit remplacent les siennes. Pas
 * de mise à jour ciblée par champ : la projection se redérive en entier du
 * produit (`listingRowsOf`), et c'est ce qui la garde juste quel que soit le
 * geste. Appelé dans la transaction du geste : la vitrine et le produit
 * changent ensemble, ou pas du tout.
 */
export abstract class ListingProjection {
  /** Les lignes du produit deviennent exactement `rows` (vide : il sort de la vitrine). */
  abstract replace(productId: string, rows: readonly ListingRow[]): Promise<void>;
}
