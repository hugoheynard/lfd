import type { SaleUnit } from "@lfd/money";

import type { PriceFloorPolicy } from "./floor-policy.js";
import type { AppliedGesture } from "./one-off-gesture.js";
import type { PromotionAdmission } from "./entities/mercuriale-promotion-policy.js";

/**
 * Le vocabulaire de la **résolution de prix** — cf.
 * `documentation/pricing/moteur/architecture-resolution-de-prix.md`.
 *
 * Ces types sont ceux du **domaine**, volontairement redéclarés ici plutôt
 * qu'importés de `@lfd/b2b-ui/pricing` : le domaine ne dépend pas d'un paquet de
 * présentation. La forme est la même (`bp` / `millicents`, entiers, grandeur
 * toujours positive, sens porté par `direction`) — et elle doit le rester : deux
 * vocabulaires pour la même chose finiraient par se contredire.
 */

/**
 * Les **étages**, dans l'ordre où ils s'appliquent.
 *
 * L'ordre **est** la décision commerciale, pas un détail : −20 % puis −5 € ne
 * donne pas le même prix que −5 € puis −20 %. Le déclarer une fois, ici, évite
 * qu'un appelant en choisisse un autre sans le savoir.
 */
export const PRICE_STAGES = ["mercuriale", "volume", "promotion", "geste"] as const;
export type PriceStage = (typeof PRICE_STAGES)[number];

/**
 * Les étages qu'une **règle** peut porter — `volume` n'en est pas.
 *
 * Le volume appartient au **barème** : une échelle entière, posée d'un geste,
 * dont l'agrégat garantit qu'elle progresse. Une règle volume libre entrait dans
 * le même étage sans passer par aucun de ces refus, et l'emportait par
 * spécificité contre le barème de la même cible.
 *
 * L'étage reste dans {@link PRICE_STAGES} parce que le **calcul** en a besoin :
 * `ladderAsRule` y présente le barème, et toutes les traces déjà figées le
 * nomment. Ce qui disparaît est la façon de l'écrire, pas l'étage.
 */
export type AuthoredPriceStage = Exclude<PriceStage, "volume">;

/** Ce qu'une règle vise, du plus large au plus précis. */
export type PriceScopeType = "global" | "category" | "product" | "variant";

/** Qui la règle vise, du plus large au plus précis. */
export type PriceAudienceType = "all" | "segment" | "company";

export interface PriceScope {
  readonly type: PriceScopeType;
  /** `null` **si et seulement si** `type === 'global'`. */
  readonly id: string | null;
}

export interface PriceAudience {
  readonly type: PriceAudienceType;
  /** `null` **si et seulement si** `type === 'all'`. */
  readonly id: string | null;
}

export type PriceDirection = "increase" | "decrease";

/**
 * De combien, dans quelle unité, dans quel sens.
 *
 * La grandeur reste **toujours positive** : « −20 % » se dit par `direction`,
 * jamais par un signe. Deux façons d'exprimer la même chose finiraient par se
 * contredire.
 *
 * 🔴 **Le montant est en MILLICENTIMES**, et le champ le dit désormais. Il
 * s'appelait `cents`, et ce nom a coûté cher : une altération modifie un PRIX
 * UNITAIRE, qui vit en millicentimes dans tout le modèle — mais trois panneaux
 * de saisie ont lu le nom du champ et converti des euros en centimes. Une règle
 * « −0,05 € » retirait donc **0,00005 €**, silencieusement, sur un écran en
 * service (corrigé le 2026-09-03).
 *
 * Le mot `cents` reste juste ailleurs, et c'est précisément le piège : un
 * `CartAdjustment` — remise d'un point de retrait, frais d'une zone — porte un
 * MONTANT, qui lui est bien en centimes. Deux unités, un seul mot : le nom devait
 * trancher, puisque le type ne le peut pas.
 */
export type PriceAlteration =
  | { readonly direction: PriceDirection; readonly mode: "percent"; readonly bp: number }
  | { readonly direction: PriceDirection; readonly mode: "amount"; readonly millicents: number };

/**
 * Le **plancher**, à deux formes (décision du 2026-08-17).
 *
 * `percent` : une fraction du prix canonique, en points de base — elle suit le
 * tarif quand le PIM augmente. `amount` : une limite absolue en **millicentimes**
 * (un plancher est un prix unitaire, pas un montant), pour un article dont on
 * connaît un coût fixe qu'un pourcentage n'exprimerait pas.
 *
 * C'est un **garde-fou** contre l'empilement accidentel, pas une règle de marge :
 * le prix de revient n'existe nulle part dans le modèle. Le jour où il existera,
 * il deviendra une troisième forme, sans rien défaire ici.
 */
export type PriceFloor =
  | { readonly mode: "percent"; readonly bp: number }
  | { readonly mode: "amount"; readonly millicents: number };

/**
 * Un plancher **posé sur une portée** — la forme sous laquelle il se saisit et
 * se persiste.
 *
 * Trois choses qu'il n'a pas, et dont chacune est une décision :
 *
 * - **pas d'étage.** Un plancher n'est pas une couche de prix, c'est la limite
 *   que l'empilement des couches ne franchit pas. Lui donner un rang le ferait
 *   composer avec les autres, alors qu'il les arbitre ;
 * - **pas d'audience.** Il protège la maison contre son propre barème, pas un
 *   client contre un autre. Un plancher négociable ne plancherait rien ;
 * - **pas de fenêtre.** Un garde-fou daté est un garde-fou qui s'ouvre tout
 *   seul un matin, sans que personne ne l'ait décidé ce matin-là.
 *
 * Reste donc la **portée**, résolue exactement comme celle des règles : le plus
 * spécifique gagne, et il n'y a rien à réapprendre.
 */
export interface ScopedPriceFloor {
  readonly id: string;
  readonly scope: PriceScope;
  /**
   * Le mur et, s'il y en a une, la porte — cf. `PriceFloorPolicy`.
   *
   * Une **politique** et non un plancher nu : quel étage s'applique dépend de la
   * commande et de l'historique, donc la portée seule ne suffit plus à répondre.
   * Les deux questions restent séparées — « quel plancher me vise ? » puis
   * « lequel de ses étages s'ouvre ? ».
   */
  readonly policy: PriceFloorPolicy;
  /**
   * Depuis quand elle arbitre — borne basse **incluse**.
   *
   * Ajoutée le 2026-09-09 : un plancher était la seule décision tarifaire sans
   * fenêtre, si bien qu'une lecture datée lui appliquait les valeurs
   * d'aujourd'hui. Il rejoint {@link inForceFor}, dont il était l'exception.
   */
  readonly validFrom: Date;
  /** Borne haute **exclue**. `null` = elle arbitre encore. */
  readonly validTo: Date | null;
}

/**
 * Une règle tarifaire.
 *
 * `replace` **pose** un prix (un engagement en euros — la mercuriale) ; `alter`
 * **modifie** le prix entrant. La distinction n'est pas cosmétique : une
 * mercuriale saisie en pourcentage suivrait le tarif de liste, ce qui n'est pas
 * ce qu'on a promis au client.
 */
export type PriceRule = {
  readonly id: string;
  readonly stage: PriceStage;
  readonly scope: PriceScope;
  readonly audience: PriceAudience;
  /** Quantité minimale d'application. `null` = aucun seuil. */
  readonly minQuantity: number | null;
  /** Borne basse **incluse**. */
  readonly validFrom: Date;
  /** Borne haute **exclue**. `null` = ouverte. */
  readonly validTo: Date | null;
  /**
   * L'instant où la règle a **cessé d'agir**, indépendamment de sa fenêtre.
   * `null` = elle n'a jamais été interrompue.
   *
   * Un seul champ pour deux gestes pourtant très différents — la suspension et
   * l'archivage — parce que le **calcul** n'a aucune raison de les distinguer :
   * les deux disent « cette règle n'agit plus ». Ce qui les sépare — une pause
   * réserve son créneau, un archivage le rend — ne regarde que le staff et la
   * base. Cf. `rule-lifecycle.ts`.
   */
  readonly suspendedFrom: Date | null;
  /** Ce que la trace affichera — en français. */
  readonly label: string;
  /**
   * **Les trois langues du libellé, pour une règle présentée par une
   * PROMOTION seulement** (plan des promotions, § 15.8, L8b) : celles de
   * l'audience de l'acheteur, que la trace FIGE. `label` en est le français.
   */
  readonly labels?: PriceStepLabels;
  /**
   * **Cette règle agit-elle malgré une mercuriale ?**
   *
   * Une mercuriale **scelle** la chaîne : elle pose un prix négocié, et les
   * étages suivants sont transparents (cf. `resolvePrice`). Sans ce scellement,
   * un client au tarif négocié cumulait sa remise déjà accordée avec l'offre
   * publique — personne ne l'avait décidé, c'était une conséquence de la
   * composition, et rien à l'écran ne le montrait.
   *
   * Le drapeau est la porte de sortie, et elle est **explicite** : `true` dit
   * « oui, cette promotion vise aussi les comptes sous mercuriale ». Le défaut
   * est `false`, parce qu'un cumul non voulu coûte de la marge en silence,
   * tandis qu'un cumul manquant se remarque tout de suite.
   *
   * Toujours `false` sur une règle d'étage `mercuriale` : une mercuriale qui
   * s'empilerait sur elle-même n'a pas de lecture.
   */
  readonly stacksOverMercuriale: boolean;
  /**
   * **Présent seulement pour une règle présentée par une PROMOTION** (`documentation/promotions/promotions.md`, § 2.2) : le rang de son public et de son acheminement, que la
   * spécificité lit en tête. Absent, la règle prend le rang de son audience.
   * Deux règles qui le portent toutes deux et s'égalent strictement ne lèvent
   * pas d'ambiguïté : la plus avantageuse pour le client gagne.
   */
  readonly promotion?: PromotionRank;
  /**
   * **« Cumulable »** — porté par une promotion seulement (plan des
   * promotions, § 16, § 16.1) : à l'étage `promotion`, les cumulables
   * s'appliquent l'une après l'autre au lieu de se disputer l'étage
   * (`cumulative-promotions.ts`). Absent = non cumulable, comme toute règle
   * de prix.
   */
  readonly cumulative?: boolean;
  /**
   * **Ce que la mercuriale laisse passer** — porté par la règle d'étage
   * `mercuriale` que rend une mercuriale, et par elle seule : sa politique de
   * promotions datée, lue à l'instant du contexte (`plan-la-mercuriale-decide.md`,
   * § 8). Quand elle scelle, une PROMOTION passe si cette politique l'accepte ;
   * absent = aucune (une règle de mercuriale écrite à la main n'en dit rien).
   */
  readonly promotionAdmission?: PromotionAdmission;
} & (
  | { readonly nature: "replace"; readonly amountMillicents: number }
  | { readonly nature: "alter"; readonly alteration: PriceAlteration }
);

/** Ce sur quoi on résout : un article, une quantité, un client, un instant. */
/** Un libellé dans les trois langues du client, sans trou. */
export interface PriceStepLabels {
  readonly fr: string;
  readonly en: string;
  readonly it: string;
}

/** Le rang de ciblage d'une promotion, en tête de la spécificité. */
export interface PromotionRank {
  readonly publicRank: number;
  readonly fulfillmentRank: number;
  /**
   * **Le rang de la décision qui a couvert l'article, quand la portée rendue
   * ne le dit plus** — présent seulement pour un article au poids qu'un
   * pourcentage couvre par sa famille ou par son mode (décision de Hugo,
   * 2026-10-31, `documentation/promotions/promotions.md`, § 2.2). La règle
   * porte alors une portée `variant` (le SKU jugé), seule forme que
   * `matchesScope` laisse passer au poids ; sans ce champ, elle prendrait le
   * rang d'une déclinaison nommée et évincerait à tort une promotion qui nomme
   * l'article, ou une famille plus proche.
   */
  readonly coverage?: PromotionCoverageRank;
}

/** Le rang de portée et la proximité de famille d'une décision de portée. */
export interface PromotionCoverageRank {
  readonly scopeRank: number;
  readonly familyCloseness: number;
}

export interface PricingContext {
  readonly at: Date;
  readonly quantity: number;
  /** Les identifiants de portée de l'article visé. */
  readonly variantSku: string;
  readonly productSku: string;
  /**
   * **La famille de l'article et ses parentes**, de la plus proche à la plus
   * lointaine — identifiants du référentiel. Une portée `category` vise
   * l'article si elle nomme l'une d'elles, et la plus proche l'emporte
   * (`familyClosenessOf`), comme pour l'heure limite.
   *
   * Vide = **famille inconnue** : aucune portée `category` ne le vise, il ne
   * reçoit que les décisions d'article et de catalogue.
   */
  readonly categoryPath: readonly string[];
  /**
   * **L'unité de vente de l'article.** Au poids (`vente-au-poids.md`, §2,
   * Hugo 2026-10-28), `quantity` compte des grammes, et les décisions qui
   * couvrent PLUSIEURS articles — portée `global` ou `category` — ne le visent
   * pas : elles se lisent à la pièce, et ne mêlent pas les unités. Tenu par
   * `matchesScope` et `scopeKeysOf`, qui doivent dire la même chose.
   */
  readonly saleUnit: SaleUnit;
  /** `null` pour une commande sans entreprise (parcours zéro friction). */
  readonly companyId: string | null;
  /**
   * Le compte dont la **mercuriale** s'applique à cet instant : le principal
   * suivi par un sous-compte, la société elle-même sinon (`sous-comptes.md`,
   * §2.2). Seule la mercuriale le lit ; les règles d'audience `company` restent
   * jugées sur `companyId`.
   */
  readonly pricingCompanyId: string | null;
  readonly segmentId: string | null;
  /**
   * **Le volume cumulé sur la période d'engagement**, cette commande comprise.
   * `null` = aucun engagement ne couvre cet article pour ce client.
   *
   * C'est la seule mesure sur laquelle l'étage **volume** se juge quand elle
   * existe : un client qui a promis 6 000 sur l'année prend son palier dès la
   * première commande de 500, parce que c'est le cumul qui compte et non le
   * panier du jour. Les autres étages continuent de lire `quantity` — le seuil
   * d'une promotion parle bien de CETTE commande.
   *
   * Elle inclut la commande en cours : sans cela, la première commande d'une
   * période partirait toujours d'un cumul nul, et le palier arriverait avec une
   * commande de retard.
   */
  readonly cumulativeQuantity: number | null;
}

/**
 * **La quantité sur laquelle l'étage volume se juge.**
 *
 * Le cumul d'un engagement s'il y en a un, la quantité de la commande sinon.
 * Écrit une fois : la résolution, l'arbitrage de spécificité et la grille des
 * paliers doivent lire le MÊME nombre, sans quoi l'écran annoncerait un palier
 * que la caisse n'appliquerait pas.
 */
export function volumeQuantityOf(context: PricingContext): number {
  return context.cumulativeQuantity ?? context.quantity;
}

/** Une règle qui **a perdu son étage** contre plus spécifique. */
export interface PriceStepRival {
  readonly ruleId: string;
  readonly label: string;
}

/** Un étage qui a produit un effet — l'unité de la trace. */
export interface PriceStep {
  readonly stage: PriceStage;
  readonly ruleId: string;
  readonly label: string;
  /**
   * Les trois langues, ÉCRITES SEULEMENT par une promotion (L8b, § 15.8) —
   * additif : une ancienne trace n'a que `label`, et tout lecteur y retombe.
   */
  readonly labels?: PriceStepLabels;
  /**
   * **La portée à laquelle la règle a agi.**
   *
   * Recopiée depuis la règle gagnante au moment où elle gagne : une étape est le
   * fait qu'une règle a agi *à cette portée-là*, et ce fait ne se redéduit pas
   * d'un `ruleId` qui survit à la suppression de sa règle.
   */
  readonly scope: PriceScope;
  /** Le prix **au sortir** de cet étage, arrondi pour l'affichage. */
  readonly resultMillicents: number;
  /**
   * Les règles que la gagnante a **évincées** dans cet étage. Vide = aucune.
   *
   * Consigné plutôt qu'oublié, pour la même raison que {@link ResolvedPrice.floored}
   * et {@link ResolvedPrice.sealedRuleIds} : c'est une décision que le moteur
   * prend et dont rien ne restait. Un commercial voyant sa règle sans effet ne
   * pouvait pas dire si elle avait expiré, si elle était scellée, ou si une
   * règle plus précise la remplaçait — les deux premiers cas étaient déjà dits,
   * le troisième ne l'était pas.
   */
  readonly supersedes: readonly PriceStepRival[];
}

/**
 * Le résultat, avec **sa trace**.
 *
 * Un chiffre seul ne se défend pas : la trace permet au panier d'afficher
 * « pourquoi ce prix », au service client de répondre, et à une facture
 * contestée de se relire.
 */
export interface ResolvedPrice {
  readonly basePriceMillicents: number;
  /**
   * Le **geste commercial ponctuel** qui a agi, avec le prix de la chaîne avant
   * lui. Absent sans geste : la résolution d'un panier n'en porte jamais.
   */
  readonly gesture?: AppliedGesture;
  readonly steps: readonly PriceStep[];
  /**
   * Le plancher a-t-il **relevé** le prix ?
   *
   * Consigné plutôt qu'avalé : un prix relevé est un prix dont une règle n'a pas
   * produit son effet, et il vaut mieux le voir avant qu'un client ne le
   * remarque.
   */
  readonly floored: boolean;
  /**
   * La chaîne est-elle **passée sous zéro**, et le prix ramené à zéro ?
   *
   * Consigné plutôt qu'avalé, pour la même raison que {@link floored} : c'est
   * le signe qu'une règle a produit autre chose que ce que son auteur croyait.
   * Une baisse en euros plus grande que le prix de l'article — « −5 € » sur un
   * croissant à 2 € — est la façon la plus banale d'y arriver, et elle ne se
   * refuse pas à la saisie puisque le canonique varie d'un article à l'autre.
   */
  readonly clampedToZero: boolean;
  /**
   * La **mercuriale qui a scellé** la chaîne, ou `null` si aucune n'agissait.
   *
   * Consigné pour la même raison que {@link floored} : c'est un prix qu'une
   * règle n'a pas produit. Sans ce champ, un commercial voyant sa promotion
   * absente de la trace ne saurait pas dire si elle a expiré, si elle a été
   * évincée par plus spécifique, ou si le tarif négocié du client l'a scellée.
   */
  readonly sealedByRuleId: string | null;
  /**
   * **Ce que la mercuriale scellante laisse passer** — `null` sans scellement.
   * Le panier le lit pour retirer cette ligne de l'assiette d'une remise que la
   * politique n'accepte pas (`plan-la-mercuriale-decide.md`, § 8, bloquant 2).
   */
  readonly sealingAdmission: PromotionAdmission | null;
  /**
   * Les règles qui **auraient agi** si la mercuriale n'avait pas scellé.
   *
   * Une par étage au plus — celle qui avait déjà gagné son étage. Un scellement
   * ne fait pas remonter une règle moins spécifique : elle avait perdu son
   * étage avant que le scellement ne se pose, et la faire ressusciter
   * appliquerait une décision que l'éviction avait écartée.
   */
  readonly sealedRuleIds: readonly string[];
  /**
   * **Ce que le moteur a regardé et n'a pas appliqué**, avec la raison.
   *
   * C'est la moitié de « pourquoi ce prix » que rien ne gardait : une règle sans
   * effet ne laissait aucune trace, et le service client ne pouvait pas
   * distinguer « elle a expiré » de « une autre l'a battue » de « votre tarif
   * négocié la scelle » (R25).
   *
   * 🔴 **Vide est une AFFIRMATION** : le moteur n'a écarté personne. C'est la
   * colonne persistée, nullable, qui porte le troisième état — « on ne
   * consignait pas encore ». Un tableau ne sait pas avouer une ignorance.
   */
  readonly rejected: readonly RejectedRule[];
  readonly finalMillicents: number;
}

/**
 * **Pourquoi une règle n'a rien produit.**
 *
 * Les cinq premières sont les conjonctions de {@link applies}, dans son ordre ;
 * les deux dernières se décident après, quand la règle était pourtant
 * applicable.
 *
 * ⚠️ En production, les cinq premières sont **rares** : l'adaptateur écarte au
 * chargement ce qui est hors fenêtre, suspendu ou hors audience, et l'index de
 * portée fait le reste. Elles existent tout de même, parce que `resolvePrice`
 * est pure et doit rester juste quand on l'appelle avec un tableau fabriqué à la
 * main — ce que fait chacun de ses tests. Nommer « seuil » tout ce qu'`applies`
 * refuse la ferait mentir exactement là.
 */
export type RejectionCause =
  | "expired"
  | "suspended"
  | "out_of_scope"
  | "out_of_audience"
  | "below_threshold"
  | "superseded"
  | "sealed";

/**
 * Une règle que le moteur a écartée, telle que la trace la garde.
 *
 * Le **libellé** est figé avec l'identifiant, et ce n'est pas une commodité
 * d'affichage : `RenamePriceRuleCommand` existe, donc le nom d'aujourd'hui n'est
 * pas forcément celui qui a facturé. Une trace qui ne porterait que des
 * identifiants serait muette six mois plus tard, ce qui est la panne même que
 * R25 ferme (vérifié le 2026-09-09 : aucune suppression physique de règle, mais
 * un renommage bien réel).
 */
export interface RejectedRule {
  readonly stage: PriceStage;
  readonly ruleId: string;
  readonly label: string;
  readonly scope: PriceScope;
  readonly cause: RejectionCause;
}
