import type { CatalogItemView } from '@lfd/contracts';
import type { CustomerShelfPricesView } from '@lfd/backoffice-contracts';

/**
 * **La liste d'un particulier au comptoir : son rayon, et rien d'autre**
 * (`commande-particulier-reglee-en-boutique.md`, § 5 — ne pas mélanger
 * les prix des deux clientèles).
 *
 * Le rayon public décide CE QUI se propose et À QUEL PRIX ; le catalogue de
 * l'équipe ne prête que la description de la rangée (famille, unité de vente,
 * pas). Un article absent du rayon — réservé à une société, pas vendu aux
 * particuliers — n'est pas montré du tout, plutôt que montré « non proposé ».
 */
export function particularShelfOf(
  catalogue: readonly CatalogItemView[],
  prices: CustomerShelfPricesView,
): readonly CatalogItemView[] {
  const onShelf = new Set(
    prices.items.filter((item) => item.lockedReason === null).map((item) => item.sku),
  );
  // Le multiple servi par le catalogue de l'équipe est celui des PROS : le
  // poser ici ferait avancer le particulier au pas d'une autre clientèle. Sans
  // multiple, le serveur juge avec celui du particulier et son refus le nomme
  // (`plan-multiple-de-commande.md`, Q5).
  return catalogue
    .filter((item) => onShelf.has(item.sku))
    .map((item) =>
      (item.orderMultiple ?? null) === null ? item : { ...item, orderMultiple: null },
    );
}
