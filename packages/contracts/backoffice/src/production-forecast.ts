import { z } from "zod";

import type { OrderSaleUnit } from "@lfd/contracts";

/**
 * **Le prévisionnel du fournil** — la matrice `produits × jours`.
 *
 * Ce n'est pas la question de la fiche d'atelier. Celui qui ouvre cet écran ne
 * cherche pas ce qu'il doit faire maintenant — c'est déjà au four — mais **le
 * mur qui arrive** : le samedi à 3 800 pièces, le week-end à couvrir, la
 * commande exceptionnelle qui double une ligne.
 *
 * Trois conséquences portées par le CONTRAT, et pas seulement par l'écran :
 *
 * - **`quantities` a toujours la longueur de `days`.** Un trou est un `0`, pas
 *   un `undefined` : sans ça, l'alignement des colonnes dépendrait du rendu, et
 *   deux navigateurs pourraient décaler une quantité d'une journée ;
 * - **`peakDate` vient du SERVEUR.** Le calculer côté écran donnerait un pic
 *   différent selon la plage affichée — donc un pic qui bouge quand on navigue,
 *   alors que c'est précisément l'information qu'on vient chercher ;
 * - **aucun montant.** Même règle que la fiche d'atelier et le bon de livraison :
 *   le fournil fabrique, il ne facture pas. L'absence est portée par le type, il
 *   n'y a pas de champ à laisser vide.
 *
 * ⚠️ **Et aucun rayon.** La matrice sort à plat, un produit par ligne. Le rayon
 * est une propriété du **catalogue d'aujourd'hui**, pas de la commande ni de la
 * journée de fabrication — c'est déjà ce que la récapitulation du jour fait, en
 * joignant le catalogue côté écran (`production-recap.ts`). Le porter ici
 * obligerait la production à connaître le référentiel, ce que la matrice des
 * frontières lui interdit, et ferait de surcroît mentir l'historique : un
 * produit qui change de rayon réécrirait les journées déjà arrêtées.
 */

/**
 * La plage demandée. Deux bornes, et pas « une semaine » : le fournil ne
 * raisonne pas en semaine calendaire, il raisonne en **jours à couvrir**.
 *
 * La **forme** seule est validée ici. Que `to` suive `from`, et que la plage
 * reste lisible d'un coup d'œil, est une règle du domaine — `ServiceRange` la
 * porte côté serveur, et un refus y nomme le cas réel.
 */
export const productionForecastQuerySchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/u, "date attendue au format AAAA-MM-JJ"),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/u, "date attendue au format AAAA-MM-JJ"),
});
export type ProductionForecastQuery = z.infer<typeof productionForecastQuerySchema>;

/**
 * **L'état d'une colonne**, calculé par le serveur à l'heure de Paris (plan
 * `documentation/fournil/arret-du-plan.md`, §5, lot A3) — l'écran ne
 * refait pas le calcul d'heure :
 *
 * - `past` : journée avant aujourd'hui ;
 * - `closed` : plan arrêté (et pas passée) ;
 * - `overdue` : plan non arrêté et en retard — aujourd'hui avec des commandes
 *   (hors un arrêt automatique encore à venir aujourd'hui) ; demain non vide,
 *   non fermé, son arrêt automatique (`closesAt`) passé ; ou un arrêt
 *   automatique échoué ou en suspens depuis plus de quinze minutes ;
 * - `closedDay` : jour fermé du fournil ;
 * - `open` : le reste.
 *
 * Un état dépend de l'HEURE autant que des données : le même jour passe
 * `open` → `overdue` sans qu'aucune ligne ne bouge en base.
 */
export type ProductionForecastDayState = "past" | "closed" | "overdue" | "closedDay" | "open";

/** Une colonne : un jour de service, son total, et s'il est arrêté. */
export interface ProductionForecastDay {
  /** `AAAA-MM-JJ`. */
  readonly date: string;
  /** Toutes références confondues — le chiffre de l'en-tête de colonne. */
  readonly totalUnits: number;
  /**
   * Combien de **commandes** composent ce total.
   *
   * Ce n'est pas un doublon du nombre de pièces, et c'est même la seule chose
   * qui le rend lisible : 1 240 pièces en 12 commandes et 1 240 pièces en 90
   * ne se préparent pas de la même façon — la seconde journée se passe à
   * répartir, pas à pétrir.
   */
  readonly orderCount: number;
  /**
   * La part des **réassorts pour demain** dans `totalUnits` (lot R3d,
   * 2026-10-21) — jamais en plus : figés au plan d'une journée close,
   * envoyés pour une journée ouverte. `orderCount` n'en compte aucun.
   */
  readonly resupplyUnits: number;
  /**
   * **Planifié, non commandé** : les pièces des colonnes du planificateur des
   * pros encore en brouillon pour ce jour — JAMAIS dans `totalUnits`, ni dans
   * `orderCount`, ni dans l'arrêt du plan. Un brouillon ne se fabrique qu'en
   * devenant une commande. `0` sur une journée arrêtée : son compte est figé,
   * la couche n'y apparaît pas. Absent (serveur d'avant la couche) vaut `0`.
   */
  readonly plannedUnits?: number;
  /**
   * `true` = la journée est **close**, et sa colonne est le compte à produire
   * arrêté à la clôture — un fait, pas une prévision.
   *
   * 🔴 La distinction n'est pas cosmétique : sur une journée close, le commerce
   * a basculé ses commandes hors de `placed`, donc la demande « attendue » y est
   * **vide**. Une colonne qui ne dirait pas d'où vient son chiffre afficherait
   * zéro pour aujourd'hui tous les matins — c'est-à-dire le contraire de ce que
   * l'écran existe pour montrer.
   */
  readonly closed: boolean;
  /**
   * L'état de la colonne. Ne remplace pas `closed` : `closed` dit d'où vient
   * le chiffre (compte arrêté ou demande ouverte) et reste vrai sur une
   * journée passée, là où `state` vaut alors `past`.
   */
  readonly state: ProductionForecastDayState;
  /**
   * L'instant ISO où le plan de cette journée s'arrête tout seul : la fin du
   * rattrapage de l'heure limite générale pour elle (2026-10-21,
   * `fournil/arret-du-plan.md` §5). Avant, un arrêt à la
   * main est refusé. `null` : aucune heure limite posée — rien ne l'arrête
   * seul, et l'arrêt à la main reste ouvert.
   */
  readonly closesAt: string | null;
  /**
   * Présent en mode manuel sur une journée à arrêter : personne ne l'arrête à
   * `closesAt`, une personne le peut à partir de là. Absent en automatique.
   * Un champ plutôt qu'un état de plus : un écran servi avant lui ne
   * connaîtrait pas la valeur.
   */
  readonly manualArrest?: ProductionForecastManualArrest;
}

/** Une journée dont le plan s'arrête à la main. */
export interface ProductionForecastManualArrest {
  /** L'heure est passée, le secours pas encore sonné : le plan attend une personne. */
  readonly awaiting: boolean;
  /** L'instant ISO du secours ; `null` : aucune heure limite posée. */
  readonly fallbackAt: string | null;
}

/** Une ligne : un produit, et ce qu'il pèse chaque jour de la plage. */
export interface ProductionForecastLine {
  readonly sku: string;
  /** Le nom **figé à la commande** — le seul dont on soit sûr qu'il a été vendu. */
  readonly productName: string;
  /**
   * L'unité de l'article (`vente-au-poids.md`, P6) : `weight` = ses
   * quantités sont des grammes. Les totaux de colonne, eux, comptent un
   * article au poids pour une pièce.
   */
  readonly saleUnit: OrderSaleUnit;
  /** Même longueur que `days`, dans le même ordre. Un trou vaut `0`. */
  readonly quantities: readonly number[];
  /** La part des réassorts dans `quantities`, jour par jour (lot R3d). */
  readonly resupplyQuantities: readonly number[];
  /**
   * **Planifié, non commandé**, jour par jour : même longueur que `days`, un
   * trou vaut `0`, une journée arrêtée aussi. Jamais dans `quantities` ni
   * dans `totalUnits`. Un article seulement planifié a sa ligne, à `0` dans
   * `quantities`. Absent (serveur d'avant la couche) vaut des `0`.
   */
  readonly plannedQuantities?: readonly number[];
  /** Le poids du produit sur toute la plage — l'ordre de lecture d'un rayon. */
  readonly totalUnits: number;
}

/**
 * La matrice entière. `lines` est ordonné par **SKU** : un ordre stable, donc
 * deux lectures de la même plage rendent la même grille. L'ordre d'AFFICHAGE
 * (rayon, puis quantité décroissante) appartient à l'écran, qui seul connaît le
 * catalogue.
 */
export interface ProductionForecastView {
  readonly days: readonly ProductionForecastDay[];
  readonly lines: readonly ProductionForecastLine[];
  /**
   * Le jour le plus chargé de la plage, ou `null` si elle est vide.
   *
   * À égalité, **le plus proche** : c'est celui qui tombe le premier, donc celui
   * qu'on prépare d'abord.
   */
  readonly peakDate: string | null;
  /** La plage entière, en pièces — la phrase qu'on lit en haut de l'écran. */
  readonly totalUnits: number;
  /**
   * Le réglage « Afficher les sous-catégories » du fournil (2026-10-30) : la
   * matrice et le dossier du jour posent alors un intertitre par sous-catégorie
   * dans chaque groupe racine. Absent = `false`.
   */
  readonly showSubcategories?: boolean;
}
