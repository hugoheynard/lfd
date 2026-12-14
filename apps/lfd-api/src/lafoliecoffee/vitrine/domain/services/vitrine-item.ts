import { type ShopImageView, type ShopItemView } from "@lfd/contracts";
import { productUrl } from "@lfd/shop-contracts";
import { type VitrineItemView, type VitrineThumbnailView } from "@lfd/backoffice-contracts";
import { HOUSE_MARK_HEIGHT, HOUSE_MARK_WIDTH, houseMarkUrl } from "@lfd/shop-contracts/house-mark";
import { unitPriceCents } from "@lfd/money";

const CENTS_PER_EURO = 100;
const FOCAL_DECIMALS = 2;

/**
 * Des centimes entiers → « 12,32 » : virgule décimale, deux décimales, sans
 * symbole ni séparateur de milliers. L'argent reste entier jusqu'ici.
 */
export function euroText(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const absolute = Math.abs(cents);
  const euros = Math.trunc(absolute / CENTS_PER_EURO);
  return `${sign}${String(euros)},${String(absolute % CENTS_PER_EURO).padStart(2, "0")}`;
}

/** Le point focal en `"x,y"` (« 0.50,0.30 »), ou `""` s'il n'y en a pas. */
export function focaleOf(image: ShopImageView): string {
  const focal = image.focal;
  if (focal === null || focal === undefined) {
    return "";
  }
  return `${focal.x.toFixed(FOCAL_DECIMALS)},${focal.y.toFixed(FOCAL_DECIMALS)}`;
}

/**
 * Le texte alternatif servi : celui de la médiathèque, ou le nom de
 * l'article quand il n'y en a pas d'écrit.
 *
 * La médiathèque replie une alternative absente sur l'URL de l'image, pour
 * qu'elle se VOIE à l'écran du staff (`media/infrastructure/library-rows.ts`,
 * `prisma-image-catalogue.ts`, vérifié le 2026-10-23) ; ce repli descend
 * jusqu'à la vue publique. Une URL n'est pas une alternative : l'agence la
 * recevait dans `<alt>`.
 */
export function altOf(image: ShopImageView, itemName: string): string {
  const alt = image.alt.trim();
  return alt === "" || alt === image.url ? itemName : image.alt;
}

function imageFor(image: ShopImageView | null, itemName: string): ShopImageView | null {
  return image === null ? null : { ...image, alt: altOf(image, itemName) };
}

/**
 * Le visuel que la vignette de l'agence montre : la vignette de la fiche,
 * sinon sa photo principale, sinon le logo de la maison — l'agence exige une
 * vignette pour chaque article (Hugo, 2026-12-02), et c'est le même repli que
 * la boutique pour un article sans photo.
 *
 * Le logo n'a ni alternative (le nom de l'article la prend, cf. {@link altOf})
 * ni point focal (`focale` vide : recadrer au centre). Sans origine de
 * boutique, il n'a pas d'adresse absolue, et la vignette reste absente plutôt
 * qu'inventée.
 */
export function thumbnailSourceOf(
  thumbnail: ShopImageView | null,
  image: ShopImageView | null,
  shopOrigin: string | null,
): ShopImageView | null {
  if (thumbnail !== null) {
    return thumbnail;
  }
  if (image !== null) {
    return image;
  }
  const url = houseMarkUrl(shopOrigin);
  return url === null
    ? null
    : { url, alt: "", width: HOUSE_MARK_WIDTH, height: HOUSE_MARK_HEIGHT, focal: null };
}

function thumbnailFor(image: ShopImageView | null, itemName: string): VitrineThumbnailView | null {
  return image === null ? null : { ...image, alt: altOf(image, itemName), focale: focaleOf(image) };
}

/** Ce qu'un article emprunte au reste du flux : les rayons, l'origine de la boutique. */
export interface VitrineItemContext {
  readonly shelfNames: ReadonlyMap<string, string>;
  /** `null` = origine non configurée : `URLProduct` est servie vide. */
  readonly shopOrigin: string | null;
}

/**
 * Les champs que l'agence lit en plus de la vue de la boutique (2026-10-23) :
 * les prix écrits en euros, le nom du rayon, la focale de la vignette, un
 * `alt` qui n'est jamais une URL, et l'adresse absolue de la fiche
 * (`URLProduct`, construite par `productUrl`, la même que la boutique sert). Rien n'est retiré : `isFeatured` et
 * `operation` se décident à côté, selon les cases de l'abonné.
 *
 * Un rayon absent de `shelves` rend un nom vide plutôt qu'un nom inventé ;
 * une origine absente, une adresse vide plutôt qu'une adresse relative.
 */
export function vitrineItemOf(
  item: Omit<ShopItemView, "isFeatured" | "operation">,
  context: VitrineItemContext,
): Omit<VitrineItemView, "isFeatured" | "operation"> {
  // Les allergènes et les prix au kilo de la boutique ne vont pas à
  // l'agence : son flux n'a pas été élargi (cf. `VitrineItemView`).
  // L'unité de vente non plus (P4 de `vente-au-poids.md`, 2026-10-28), ni la
  // quantité minimale (M2 de `plan-quantite-minimale.md`, 2026-10-29), ni
  // le multiple de commande (`plan-multiple-de-commande.md`), ni
  // les promotions qu'un acheminement ouvrirait (L10 des promotions), ni le
  // nom des promotions du prix affiché (2026-11-02), ni le kilo barré sous
  // une promotion (`saisir-un-prix.md`, K1, 2026-11-04), ni la description
  // longue (décidée pour la fiche de la boutique seule, 2026-11-25).
  const {
    allergens,
    proPricePerKgMillicents,
    publicPricePerKgTtcCents,
    catalogPricePerKgMillicents,
    catalogPricePerKgTtcCents,
    saleUnit,
    weightStepGrams,
    weightMinGrams,
    minQuantity,
    orderMultiple,
    fulfillmentOffers,
    promotionNames,
    description,
    ...shown
  } = item;
  void allergens;
  void proPricePerKgMillicents;
  void publicPricePerKgTtcCents;
  void catalogPricePerKgMillicents;
  void catalogPricePerKgTtcCents;
  void saleUnit;
  void weightStepGrams;
  void weightMinGrams;
  void minQuantity;
  void orderMultiple;
  void fulfillmentOffers;
  void promotionNames;
  void description;
  return {
    ...shown,
    image: imageFor(item.image, item.name),
    thumbnail: thumbnailFor(
      thumbnailSourceOf(item.thumbnail, item.image, context.shopOrigin),
      item.name,
    ),
    unitPriceTTC: euroText(item.unitPriceTtcCents),
    unitPriceHT: euroText(unitPriceCents(item.unitPriceMillicents)),
    shelfName: context.shelfNames.get(item.shelfId) ?? "",
    URLProduct: productUrl(context.shopOrigin, item.sku) ?? "",
  };
}
