import type { ShopCatalogueView } from "@lfd/contracts";

/**
 * **La boutique réduite à une opération** — ce que voit un particulier quand
 * l'équipe a choisi de ne leur montrer qu'elle.
 *
 * Garde l'opération et ses articles, vide les rayons. `key` `null` = tout le
 * catalogue : la vue est rendue telle quelle.
 *
 * Échoue fermé : une opération que la vue ne montre pas — masquée, archivée,
 * terminée — laisse une vue VIDE, jamais le catalogue entier.
 *
 * 🔴 À n'appliquer qu'aux routes de la boutique, sur une vue servie au public.
 * Plus bas, `RecognisedShelf` et `ReadShopCatalogueQuery` servent aussi la
 * saisie de l'équipe et le site de l'agence.
 */
export function narrowedToOperation(
  view: ShopCatalogueView,
  key: string | null,
): ShopCatalogueView {
  if (key === null) {
    return view;
  }
  const operations = view.operations.filter((operation) => operation.key === key);
  const kept = new Set(operations.flatMap((operation) => operation.skus));
  return { shelves: [], items: view.items.filter((item) => kept.has(item.sku)), operations };
}
