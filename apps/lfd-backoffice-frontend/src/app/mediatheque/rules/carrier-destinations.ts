import type { MediaCarrierView } from '@lfd/pim-contracts';

/**
 * Où mène un porteur, et comment il se nomme — une entrée par `kind`.
 *
 * Une table plutôt qu'un ternaire : un porteur de plus est une ligne de plus.
 * Les chemins des fiches et des familles ont été vérifiés dans
 * `pim/pim.routes.ts` le 2026-09-23 : enfants DIRECTS de `pim`, et « familles »
 * se dit `categories` dans l'URL. La vitrine vit en `/vitrine`, hors de
 * l'espace B2B (`documentation/commandes/boutique/boutique-rayon-layout.md`, D7).
 * Les opérations datées (2026-09-24) mènent à `/operations/<clé>` : la
 * route naît avec l'écran de préparation, au lot front du plan
 * `documentation/operations-datees/architecture-operations-datees.md`.
 * Les produits de la Folie Shop mènent à `/folie-shop/produits/<id>`, les
 * collections à `/folie-shop/collections/<id>` : les fiches de l'espace Folie
 * Shop (`documentation/folie-shop/le-catalogue.md`, § 8.0).
 */
const CARRIER_DESTINATIONS: Readonly<
  Record<
    MediaCarrierView['kind'],
    { readonly word: string; readonly path: (id: string) => readonly string[] | null }
  >
> = {
  product: { word: 'Fiche', path: (id) => ['/pim', 'produits', id] },
  category: { word: 'Famille', path: (id) => ['/pim', 'categories', id] },
  storefront: { word: 'Vitrine', path: () => ['/vitrine'] },
  operation: { word: 'Opération', path: (key) => ['/operations', key] },
  folie_shop_product: { word: 'Produit Folie Shop', path: (id) => ['/folie-shop', 'produits', id] },
  folie_shop_collection: {
    word: 'Collection Folie Shop',
    path: (id) => ['/folie-shop', 'collections', id],
  },
  // Sans lien : leurs écrans naissent avec l'espace Folie Event (lot E1.7).
  folie_event_theme: { word: 'Thème Folie Events', path: () => null },
  folie_event_recurring_event: {
    word: 'Événement récurrent Folie Events',
    path: (id) => ['/folie-event/rendez-vous', id],
  },
  folie_event_event: { word: 'Événement Folie Events', path: () => null },
  // Sans lien ni nom : la personne n'a pas accès à ce porteur.
  restricted: { word: 'Accès réservé', path: () => null },
};

/** Le mot qui précède le libellé d'un porteur : « Fiche », « Famille », « Vitrine ». */
export function carrierWord(carrier: MediaCarrierView): string {
  return CARRIER_DESTINATIONS[carrier.kind].word;
}

/** Le chemin du routeur qui ouvre un porteur ; `null` : il ne s'ouvre pas. */
export function carrierPath(carrier: MediaCarrierView): readonly string[] | null {
  return CARRIER_DESTINATIONS[carrier.kind].path(carrier.id);
}
