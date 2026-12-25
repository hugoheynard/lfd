/** Le nom d'un article dans les langues de la boutique — le français toujours. */
export interface ShopGiftName {
  readonly fr: string;
  readonly en?: string;
  readonly it?: string;
}

/**
 * **Une offre cadeau encore disponible**, telle que la boutique la lit
 * (`documentation/promotions/plan-cadeaux-de-commande.md`, § 2 bis).
 *
 * - `GET /shop/gifts` — la clientèle `public`, sans connexion ;
 * - `GET /shop/gifts/mine` — celle de la société agissante.
 *
 * Une annonce, jamais une réservation : la passation compte sous verrou et
 * reste seule à retenir. Le nombre restant n'est pas servi ici.
 */
export interface ShopGiftView {
  /** À renvoyer en `expectedGiftOfferId` à la passation. */
  readonly offerId: string;
  /** L'article offert : le rayon ne le sert pas à cette clientèle. */
  readonly item: {
    readonly sku: string;
    readonly name: ShopGiftName;
    readonly image: {
      readonly url: string;
      readonly alt: string;
      readonly focal: { readonly x: number; readonly y: number } | null;
    } | null;
  };
  /** `per_item` : une pièce par article éligible ; `per_order` : une par commande. */
  readonly rule: "per_item" | "per_order";
  /** Le seuil de l'offre, en commandes — « aux 500 premières ». Jamais ce qu'il en reste. */
  readonly orderLimit: number;
  /** Les articles qui y donnent droit, parmi ceux servis à l'appelant — jamais le produit offert. */
  readonly skus: readonly string[];
}

/** La plus ancienne d'abord : la première que le panier remplit est la sienne. */
export type ShopGiftsView = readonly ShopGiftView[];
