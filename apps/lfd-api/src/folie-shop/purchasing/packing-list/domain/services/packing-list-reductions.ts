import type { ShippableItem } from "../../../shipment/domain/ports/shippable-items.js";
import type { Allocation } from "./match-packing-list.js";

/** Une ligne du conteneur que l'import baisse, ou retire (`after` à zéro). */
export interface PackingListReduction {
  readonly item: ShippableItem;
  readonly before: number;
  readonly after: number;
}

/**
 * **Ce qu'une liste retire au conteneur** (`plan-stock.md`, § 4.4 bis) : elle
 * remplace les lignes de son fournisseur, donc ce qu'elle n'annonce pas part.
 *
 * @param carried les lignes de ce fournisseur déjà dans le conteneur.
 * @param loaded ce que la liste y met ; un article peut y être plusieurs fois.
 */
export function reductionsOf(
  carried: readonly Allocation[],
  loaded: readonly Allocation[],
): readonly PackingListReduction[] {
  const after = new Map<string, number>();
  for (const { item, pieces } of loaded) {
    after.set(item.orderItemId, (after.get(item.orderItemId) ?? 0) + pieces);
  }
  return carried
    .map(({ item, pieces }) => ({
      ...{ item, before: pieces, after: after.get(item.orderItemId) ?? 0 },
    }))
    .filter((line) => line.after < line.before);
}

/**
 * Une ligne qui partirait sans que la personne l'ait vue dans l'aperçu, ou
 * `null`.
 *
 * @param seen les articles de commande dont l'aperçu montrait le départ ; `null` :
 *        l'appelant ne le dit pas. Seule une commande soldée le retient alors :
 *        ses pièces ne reviendraient pas, celles d'une commande en cours se
 *        rechargent.
 */
export function unseenRemoval(
  reductions: readonly PackingListReduction[],
  seen: readonly string[] | null,
): PackingListReduction | null {
  return (
    reductions.find(
      ({ item, after }) =>
        after === 0 &&
        (seen === null ? item.orderStatus !== "placed" : !seen.includes(item.orderItemId)),
    ) ?? null
  );
}
