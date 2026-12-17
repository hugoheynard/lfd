import { z } from "zod";

import type { OrderAccess } from "./catalog-reservation.js";

/**
 * Le catalogue **vu du paramétrage** — ce que le PIM envoie ET ce que la
 * plateforme décide (masquage, mise en avant), côte à côte.
 *
 * Distinct de `catalog.ts`, qui sert la boutique. Le prix, lui, ne se décide
 * plus ici depuis le lot D (2026-10-15) : il vient du référentiel.
 */

/** Un allergène tel qu'une étiquette le nomme. */
export interface CatalogAllergenView {
  /** La catégorie réglementaire INCO — la clé, stable et non traduite. */
  readonly category: string;
  /** Le libellé d'étiquette, en français. C'est lui qui fait foi. */
  readonly label: string;
}

/**
 * À qui un article se vend, tel que le référentiel le dit — une valeur de donnée.
 * `resupply` : à personne, il se commande seulement en réassort des boutiques.
 */
export type CatalogItemAudience = "pro" | "public" | "both" | "resupply";

export interface CatalogAdminItemView {
  readonly sku: string;
  /** Le SKU du produit dont l'article est une déclinaison. */
  readonly productSku: string;
  readonly name: string;
  readonly categoryId: string;
  readonly categoryName: string;

  /**
   * Le prix pro HT du référentiel, en millicentimes — **le seul prix** de
   * l'article depuis le lot D (`plan-catalogue-synchronise-par-audience.md`,
   * 2026-10-15). `b2bPriceMillicents`, `effectivePriceMillicents` et
   * `decidedPublicTtcCents` sont retirés : la plateforme ne décide plus de
   * prix, il se change dans la fiche du référentiel.
   *
   * `null` = pas de prix pro : l'article n'est pas vendu aux pros, jamais
   * « gratuit » (2026-10-27, `saisir-un-prix.md`).
   */
  readonly pimPriceMillicents: number | null;

  /**
   * **L'étiquette publique reçue du référentiel**, en centimes **TTC**.
   * `null` = le référentiel n'en a pas poussé — l'article n'est alors pas
   * vendable à la vitrine publique, et l'écran doit le dire.
   *
   * 🔴 **En TTC, et c'est une unité différente de ses voisines.** Le prix pro
   * est un HT en millicentimes parce qu'il est DÉRIVÉ ; celui-ci est le nombre
   * qu'un humain a tapé sur une étiquette (D1, et `@lfd/money` : les
   * millicentimes sont réservés aux dérivés). Les afficher côte à côte sans
   * écrire « HT » et « TTC » ferait comparer deux choses qui ne se comparent
   * pas.
   */
  readonly publicTtcCents: number | null;
  /**
   * Le taux de TVA du contexte **public** (« à emporter », D7). `null` = aucun.
   *
   * ⚠️ Distinct de `vatRatePercent`, qui est celui du contexte
   * **professionnel** : le même article peut être à 5,5 % au comptoir et à 10 %
   * sur place, et rien n'oblige les deux canaux à porter le même.
   */
  readonly publicVatRatePercent: number | null;
  /**
   * `null` = la famille n'a pas de régime de TVA dans le PIM. L'article est
   * alors visible ici mais **pas vendable** : l'écran doit le dire, plutôt que
   * de laisser croire à un catalogue en ligne.
   */
  readonly vatRatePercent: number | null;

  /**
   * Les allergènes de l'article, **projetés INCO** — les catégories d'étiquette
   * (« Fruits à coque »), pas les codes GS1 du stockage.
   *
   * `null` = **aucune fiche réglementaire** déclarée dans le PIM. `[]` = fiche
   * déclarée, aucun allergène. Les confondre transformerait un oubli de saisie
   * en promesse au consommateur — c'est la seule faute qui compte sur ce champ.
   */
  readonly allergens: readonly CatalogAllergenView[] | null;
  /**
   * Vrai si un code stocké **n'apparaît pas** dans la liste projetée — la fiche
   * affichée est alors INCOMPLÈTE, et l'écran doit le dire plutôt que de rendre
   * une liste amputée qui a l'air entière.
   *
   * Deux causes, et elles comptent toutes les deux : le code n'existe plus dans
   * le référentiel, **ou** il existe sans obligation UE (sarrasin, maïs, noix
   * de coco) et la projection INCO l'écarte. Ne compter que la première a fait
   * afficher « Sans allergène » sur des articles qui en déclaraient un.
   *
   * ⚠️ Corollaire pour l'écran : `allergens: []` ne vaut « aucun allergène »
   * que si ce drapeau est **faux**.
   */
  readonly allergensIncomplete: boolean;

  /** Masqué de la boutique **professionnelle**. */
  readonly isHidden: boolean;
  /**
   * Masqué de la boutique **publique** — une décision distincte.
   *
   * ⚠️ `isHidden` valait pour les deux jusqu'au 2026-09-21. Son nom ne dit
   * toujours pas « pro » : la colonne est citée par du code servi, et la
   * renommer coûterait un déploiement pour un gain de lecture seule.
   */
  readonly isHiddenPublic: boolean;
  /**
   * À qui le référentiel vend cet article (`pro`, `public`, `both`), posé par
   * le fait de sa fiche (lot 2a de `plan-catalogue-synchronise-par-audience.md`).
   * `null` = jamais reçu par un fait, et se lit `both` : c'est ce que fait tout
   * article avant l'audience.
   *
   * ⚠️ Il ne se règle pas ici : le masquage ne fait que RETIRER, il ne peut pas
   * montrer aux pros un article que le référentiel dit `public`.
   */
  readonly audience: CatalogItemAudience | null;
  /**
   * **À valider pour la boutique publique** (lot 3 de
   * `plan-catalogue-synchronise-par-audience.md`) : arrivé récemment, vu des
   * pros, pas encore servi au public. Distinct de `isHiddenPublic` — « personne
   * ne l'a encore regardé » n'est pas « on l'a masqué exprès ».
   */
  readonly publicReviewPending: boolean;
  /**
   * **À valider pour les pros** — même règle côté professionnel (Hugo,
   * 2026-10-15, option 2) : un article neuf n'est ni vu ni commandable par
   * les pros tant que personne ne l'a validé pour eux.
   */
  readonly proReviewPending: boolean;
  /**
   * **Mis en avant, par audience** (2026-10-18) — ce que la tuile du lecteur
   * marque « Incontournable ». Le booléen unique d'avant (`isFeatured`) est
   * retiré : son seul lecteur était le back-office.
   */
  readonly isFeaturedPro: boolean;
  readonly isFeaturedPublic: boolean;
  /**
   * **Qui peut le commander** — l'accès EFFECTIF : la décision du Catalogue
   * publié, sinon le repli sur la case « sur mesure » du référentiel et les
   * réservations (`plan-qui-peut-commander.md`, A2).
   */
  readonly orderAccess: OrderAccess;
  /** Réservé à certains clients (`orderAccess` = `selected_accounts`), gardé pour ses lecteurs. */
  readonly isCustomRecipe: boolean;
  /**
   * **Réservé à au moins un compte** (S1) : jamais servi au public, ni à la
   * vitrine (S3). Le détail des comptes vit sur l'article (`/reservation`).
   */
  readonly isReserved: boolean;
  /**
   * Vendu **seulement pendant une opération** (fil v11), tel que reçu. Porté ici
   * parce que ce port est le miroir que le contrôle de parité confronte.
   */
  readonly operationOnly: boolean;

  /**
   * Qui a décidé, et quand. `null` tant que personne n'a rien décidé.
   *
   * L'id de la fiche staff de l'auteur, ou une valeur qui ne désigne personne —
   * un marqueur (`system`, `seed-pim`…) ou un `sub` que la conversion n'a
   * rattaché à aucune fiche. L'écran affiche `decidedByName` et ne lit ce champ
   * que quand le nom manque.
   */
  readonly decidedBy: string | null;
  /**
   * « Prénom Nom » de l'auteur, résolu au serveur par l'annuaire. `null` =
   * la valeur ne désigne aucune fiche (marqueur, `sub` jamais lié) :
   * l'écran affiche alors `decidedBy` tel quel.
   */
  readonly decidedByName: string | null;
  readonly decidedAt: string | null;
  /** Quand le PIM a envoyé ces faits pour la dernière fois. */
  readonly receivedAt: string;
}

/**
 * **Masquer un article pour une audience, ou l'y remettre** — la route unique
 * du masquage (`PUT admin/catalog/:sku/masking`, H5 ; §4 de
 * `documentation/catalogue/catalogue-synchronise.md`). Elle remplace les deux
 * routes d'avant (`:sku/visibility`, `:sku/public-visibility`), retirées le
 * 2026-10-15 (pré-release, seul lecteur : le back-office).
 *
 * Le serveur refuse de masquer pour une audience à laquelle le référentiel ne
 * vend pas l'article (409, `catalog.item.masking_outside_audience`).
 */
export const setMaskingPayloadSchema = z.object({
  audience: z.enum(["pro", "public"]),
  hidden: z.boolean(),
});
export type SetMaskingPayload = z.infer<typeof setMaskingPayloadSchema>;

/** Au plus autant de SKU par validation : « Tout afficher » d'un catalogue entier tient dedans. */
export const REVIEW_BATCH_MAX = 500;

/**
 * **Valider** un ou plusieurs articles arrivés du référentiel, pour une ou
 * deux audiences (`POST admin/catalog/review/approve`, lot 3 de
 * `plan-catalogue-synchronise-par-audience.md` ; côté pro, décision de Hugo du
 * 2026-10-15). Tout ou rien : un SKU que la plateforme ne vend plus fait
 * échouer le lot (404). Une audience pour laquelle l'article n'attendait rien
 * est sans effet.
 */
export const approveReviewPayloadSchema = z.object({
  skus: z.array(z.string().min(1)).min(1).max(REVIEW_BATCH_MAX),
  audiences: z.array(z.enum(["pro", "public"])).min(1),
});
export type ApproveReviewPayload = z.infer<typeof approveReviewPayloadSchema>;

/**
 * Mettre en avant pour une audience, ou l'en retirer
 * (`PUT admin/catalog/:sku/featured`, 2026-10-18).
 *
 * Le serveur refuse de mettre en avant un article **masqué** pour cette
 * audience (409, `catalog.item.featured_while_hidden`), ou qu'il ne lui vend
 * pas (409, `catalog.item.featuring_outside_audience`).
 */
export const setCatalogFeaturedPayloadSchema = z.object({
  audience: z.enum(["pro", "public"]),
  featured: z.boolean(),
});
export type SetCatalogFeaturedPayload = z.infer<typeof setCatalogFeaturedPayloadSchema>;

/**
 * Ce que le tableau de bord de la comptabilité doit savoir du catalogue, en une
 * lecture.
 *
 * Trois nombres et une date, choisis pour répondre à trois questions
 * différentes — pas pour faire un joli triptyque :
 *
 * - `onSale` : ce qu'un client peut commander aujourd'hui ;
 * - `withoutVatRate` : ce qui est **bloqué**, et le seul chiffre de cet écran
 *   qui appelle un geste. Un article sans régime de TVA n'est pas masqué et
 *   n'est pas vendable pour autant ; il disparaît de la boutique sans que rien
 *   ne le dise ;
 * - `hidden` : ce qu'on a retiré de la vente exprès, à ne pas confondre avec le
 *   précédent.
 *
 * La boîte de réception qu'elle laissait de côté est partie en X2
 * (2026-10-17) : les faits du catalogue s'appliquent fiche par fiche.
 */
export interface CatalogSummaryView {
  readonly onSale: number;
  readonly withoutVatRate: number;
  readonly hidden: number;
}
