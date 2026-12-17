import type { OrderLineAllergens } from "@lfd/contracts";

import type { CatalogFamily } from "../catalog-family.js";
import type { CatalogSaleUnit } from "../catalog-sale-unit.js";
import type { MenuMark } from "../sub-account-menu-verdict.js";
import type { CatalogTranslations } from "../catalog-translations.js";
import type { ShopAllergenFacts } from "../shop-allergens.js";
import type { SoldAudience } from "../served-to.js";
import type { CatalogMinQuantities } from "../catalog-min-quantities.js";
import type { CatalogOrderMultiples } from "../catalog-order-multiples.js";
import type { CatalogViewer } from "../catalog-viewer.js";
import type { CatalogReservationMark } from "../served-to-viewer.js";

/** Un article vendable, prix **résolu** : la décision locale a déjà gagné. */
export interface ResolvedCatalogItem {
  readonly sku: string;
  /**
   * Le SKU du **produit** dont cet article est une déclinaison.
   *
   * Rendu parce que les deux ne coïncident pas : le PIM dérive le SKU d'une
   * déclinaison de celui de son produit (`VIE-001` → `VIE-001-1`), alors que le
   * seed B2B vend le SKU produit. C'est la clé qui permet de comparer les deux
   * catalogues avant de basculer — sans elle, la comparaison ne verrait que
   * 92 disparitions et 92 apparitions.
   */
  readonly productSku: string;
  readonly name: string;
  /**
   * Le nom de la **fiche** (fil v16) — lu par la grille de prix, qui range
   * famille, produit et déclinaison en colonnes (`export-grille-de-prix.md`).
   * `null` = non reçu du référentiel ; absent = un lecteur qui ne le porte pas.
   * La vitrine ne l'affiche pas (`shopItemName`).
   */
  readonly productName?: string | null;
  /** Prix HT en **millicentimes** réellement applicable — celui du B2B s'il existe. */
  readonly unitPriceMillicents: number;
  /** Le prix du PIM, gardé pour que l'écran puisse montrer l'écart. */
  readonly pimPriceMillicents: number;
  readonly vatRate: number;
  /**
   * **Jusqu'à quand on prend commande de cet article**, tel que le référentiel
   * l'a résolu. `null` = il n'en déclare aucune, et la règle du commerce
   * s'applique.
   */
  readonly orderTimeLimit: {
    readonly daysBefore: number;
    readonly time: string;
    readonly graceMinutes: number;
    /** L'équipe peut passer outre cette limite (avec le droit, en saisie). */
    readonly staffMayExceed: boolean;
  } | null;
  readonly categoryId: string;
  readonly categoryName: string;
  /**
   * **À qui l'article se vend**, tel que le référentiel le dit — `both` pour
   * une ligne jamais reçue par un fait (cf. `servedTo`). Une lecture publique
   * ne rend jamais `pro` : `servedTo` l'a écarté avant.
   */
  readonly audience: SoldAudience;
  /**
   * **L'article est-il réservé, et à qui pour ce lecteur**
   * (`plan-articles-sur-mesure.md`, § 5) — `servedToViewer` l'a déjà admis.
   * `other` chez un pro reconnu = listé non commandable (S2, S7) ; chez le
   * personnel, l'étiquette « réservé à un autre compte ».
   */
  readonly reservation: CatalogReservationMark;
  /**
   * **Dans la carte du sous-compte ?** (`carte-des-sites.md`, § 3.4) —
   * `off` chez un pro = verrouillé ; chez le personnel qui regarde un compte,
   * l'étiquette « hors carte ». Se lit avec `reservation` par `isOrderable`.
   */
  readonly menu: MenuMark;
  /** « Équipe seulement » : rendu au personnel et à la saisie de l'équipe, jamais à un client. */
  readonly staffOnly?: true;
  /**
   * Les traductions de `name`, `note`, `description` et `categoryName` (lot des langues,
   * 2026-10-18). Vides tant que rien n'est reçu : la vitrine sert alors le
   * français (`inLanguage`).
   */
  readonly translations: {
    readonly name: CatalogTranslations;
    readonly note: CatalogTranslations;
    readonly description: CatalogTranslations;
    readonly categoryName: CatalogTranslations;
  };
  /**
   * Sa famille, lignée comprise — ce que la tarification vise et ce par quoi
   * un écran range. `categoryId` et `categoryName` en sont la tête, gardés pour
   * leurs lecteurs (vitrine, comparaison d'arrivée).
   */
  readonly family: CatalogFamily;
  /**
   * L'unité vendue **par défaut** du produit.
   *
   * Un produit peut avoir plusieurs déclinaisons (l'unité, le carton) ; c'est
   * celle-ci que le seed connaissait, et c'est donc elle qu'une comparaison
   * doit rapprocher. Sans ce drapeau, le carton écrase l'unité dans un index
   * par produit, et le rapport annonce qu'un croissant coûte 60 €.
   */
  readonly isDefault: boolean;
  /**
   * **L'unité de vente** (`vente-au-poids.md`, P3) : au poids, la quantité
   * se compte en grammes et le prix s'entend AU KILO. Le pas et le minimum, en
   * grammes, sont ce contre quoi une quantité commandée se valide ; `null` à
   * la pièce (CHECK en base).
   */
  readonly saleUnit: CatalogSaleUnit;
  readonly weightMinGrams: number | null;
  readonly weightStepGrams: number | null;
  /**
   * **La quantité minimale d'achat**, en pièces, par clientèle
   * (`plan-quantite-minimale.md`, M2) — effective, telle que publiée. La
   * vitrine en sert celle de qui regarde ; la commande ne la lit pas encore (M4).
   */
  readonly minQuantities: CatalogMinQuantities;
  /**
   * **Le multiple de commande**, en pièces, par clientèle
   * (`plan-multiple-de-commande.md`, X2) — effectif, tel que publié.
   */
  readonly orderMultiples: CatalogOrderMultiples;
  /**
   * Mis en avant **pour le lecteur de cette lecture** (2026-10-18) : la
   * décision pro pour une lecture pro, la publique pour une lecture publique.
   */
  readonly isFeatured: boolean;
  /**
   * Ce que le référentiel déclare pour cet article — codes **et** mentions.
   *
   * Il traverse ce port pour une seule raison : être figé sur la ligne de
   * commande. Les codes disent ce qui est vrai, les libellés ce qui a été dit au
   * client, et la traduction n'est pas stable dans le temps.
   *
   * `null` = article reçu avant que le fil ne porte les mentions. Une absence,
   * qu'aucun défaut ne doit transformer en « aucun allergène ».
   */
  readonly allergens: OrderLineAllergens | null;
  /**
   * **Ce que la vitrine dit des allergènes** — l'état et les libellés par
   * langue (`plan-allergenes-en-boutique.md`, 2026-10-27). À côté de
   * {@link allergens}, pas à sa place : celui-là se fige dans une commande,
   * celui-ci se montre avant l'achat.
   */
  readonly shopAllergens: ShopAllergenFacts;
  /**
   * **Ce que la vitrine montre** : la ligne sous le nom, le packshot, et la
   * vignette de rayon.
   *
   * Reçus du référentiel et rendus tels quels. `null` = rien n'a été saisi
   * là-bas — jamais une chaîne vide, qui dirait « effacé ».
   */
  readonly note: string | null;
  /**
   * La **description longue** de la fiche, que la fiche de la boutique
   * affiche sous la ligne (décision de Hugo, 2026-11-25) — la tuile du rayon
   * ne la lit pas. `null` = rien d'écrit, ou pas encore reçue.
   */
  readonly description: string | null;
  readonly image: {
    readonly url: string;
    readonly alt: string;
    readonly width: number | null;
    readonly height: number | null;
    /** Le point focal (depuis le 2026-10-10) ; `null` = recadrer au centre. */
    readonly focal: { readonly x: number; readonly y: number } | null;
  } | null;
  /**
   * La **vignette de rayon** — distincte du packshot, et pas un doublon :
   * l'une est cadrée serré pour être lisible à 200 px dans une grille, l'autre
   * présente la pièce en ouverture de fiche. 4/3 contre 3/2.
   *
   * ⚠️ `null` = la fiche n'en désigne pas, et le récepteur retombe sur
   * {@link image}. C'est ce que la vitrine faisait pour TOUT avant le fil
   * v10 : le rôle `thumbnail` ne traversait pas, donc le choisir à l'écran ne
   * produisait aucun effet.
   */
  readonly thumbnail: {
    readonly url: string;
    readonly alt: string;
    readonly width: number | null;
    readonly height: number | null;
    /** Le point focal (depuis le 2026-10-10) ; `null` = recadrer au centre. */
    readonly focal: { readonly x: number; readonly y: number } | null;
  } | null;
}

/**
 * Port de **lecture** du catalogue, décisions locales déjà appliquées.
 *
 * Les appelants ne voient jamais les deux tables : ils voient un catalogue. La
 * composition est faite ici une seule fois — la laisser fuir donnerait autant de
 * versions de « quel prix s'applique » qu'il y a d'écrans.
 *
 * 🔴 **Le mur des articles réservés est ici** (`plan-articles-sur-mesure.md`,
 * § 5) : chaque méthode reçoit un `CatalogViewer`, jamais une audience seule.
 * Et **aucun cache clé par audience ne porte d'article réservé** : un futur
 * cache du rayon sera clé par société, ou ne gardera que les articles non
 * réservés. Au 2026-10-30, rien ne met le catalogue en cache — le cache des
 * matériaux de prix (`PricingMaterialsCache`) ne porte que des décisions de
 * prix, aucun article (vérifié ce jour-là).
 */
/**
 * **À QUI l'on sert** — et c'est la seule chose qui change le prix d'entrée.
 *
 * 🔴 Un `pro` achète au tarif de son canal : le prix du référentiel, ou celui
 * que la plateforme a posé par-dessus. Un `public` achète **l'étiquette** — le
 * prix saisi au référentiel, mis hors taxe au taux de son contexte de vente.
 * Les deux sont des hors taxe et c'est tout ce qu'ils partagent ; servir l'un
 * pour l'autre facture au mauvais tarif, dans un sens ou dans l'autre.
 *
 * Nommée plutôt que déduite d'un `companyId === null` chez chaque lecteur : la
 * déduction est juste, mais elle appartient à UN endroit (`ShopCataloguePricing`),
 * et la recopier ferait qu'un jour l'un des lecteurs l'oublierait.
 */
export type ShopAudience = "pro" | "public";

export abstract class CatalogReader {
  /**
   * Tout ce qui est vendable **pour ce lecteur**, masqués et réservés à
   * d'autres exclus, dans l'ordre d'affichage.
   *
   * ⚠️ « Vendable » dépend de qui regarde : un article dont le référentiel n'a
   * pas encore poussé le prix public n'est pas vendable au `public`, alors
   * qu'il l'est au `pro`. Il est ÉCARTÉ plutôt que servi au tarif pro — le même
   * refus que pour un article sans taux de TVA, et pour la même raison.
   */
  abstract listSellable(viewer: CatalogViewer): Promise<ResolvedCatalogItem[]>;

  /**
   * L'article vendu sous ce **SKU de vente** (`shopSkuOf`) : la déclinaison
   * par défaut sous sa référence ; une autre déclinaison, seulement si sa fiche
   * montre chaque déclinaison en vignette (`plan-declinaisons-en-vignette.md`,
   * V4) — la caisse vend ce que la vitrine montre.
   *
   * 🔴 **Un SKU produit ne rend plus rien** depuis la bascule du 2026-10-29
   * (`plan-defaut-sous-sa-reference.md`, L3). Il rendait le défaut, parce que
   * la boutique l'avait toujours vendu sous lui. La migration de bascule a
   * réécrit toute référence produit stockée (commandes, paniers, brouillons,
   * fournil, colisage…) vers celle du défaut : il n'en reste nulle part, et
   * il n'y a pas de table de traduction (décision de Hugo, 2026-10-29).
   *
   * `null` si le produit est inconnu, masqué, ou sans taux de TVA — un article
   * qu'on ne sait pas facturer ne se vend pas.
   */
  abstract findByShopSku(
    productSku: string,
    viewer: CatalogViewer,
  ): Promise<ResolvedCatalogItem | null>;

  /**
   * Les articles de **plusieurs** SKU de vente, en une lecture, indexés par
   * le SKU demandé — cf. {@link findByShopSku}.
   *
   * Par lot, et pour la même raison que le port des volumes : un panier de vingt
   * lignes, une liste d'habitudes de cinquante articles, résolus un par un,
   * feraient autant de requêtes. Un SKU inconnu est **absent** de la table
   * rendue plutôt que présent à `null` — l'appelant distingue ainsi « inconnu »
   * de « pas demandé ».
   */
  abstract listByShopSkus(
    productSkus: readonly string[],
    viewer: CatalogViewer,
  ): Promise<ReadonlyMap<string, ResolvedCatalogItem>>;
}
