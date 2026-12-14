import { z } from "zod";

import type { CatalogFamilyView } from "@lfd/contracts";
import type { LineOptionMention } from "@lfd/contracts";
import type { OrderSaleUnit } from "@lfd/contracts";
import type {
  WorkshopBatch,
  WorkshopDeadline,
  WorkshopLineContainer,
} from "./production-batches.js";
import type { QualityLineStatus } from "./production-quality.js";
import type { ProductionGrouping, ProductionTrackingLevel } from "./production-settings.js";

/**
 * **La fiche d'atelier** : ce que le fournil a à sortir aujourd'hui, et ce qui
 * est déjà sorti.
 *
 * C'est le compte à produire d'une journée, rendu cochable. Aucun prix, aucun
 * nom de client, aucun total en euros — et comme sur `AtelierSheet`, l'absence
 * est portée par le TYPE plutôt que par une consigne : il n'y a pas de champ à
 * laisser vide, donc rien à remplir par distraction.
 *
 * ## Ce que la fiche ne porte PAS, et pourquoi
 *
 * **Un calcul à l'écran** (décidé le 2026-09-14). Rayons, piles, compteurs et
 * journée travaillée sont servis : l'écran affiche et relit. Le rayon vient d'un
 * port que le commerce implémente — la production ne lit toujours pas le
 * catalogue.
 *
 * **Un taux de casse.** La maquette montre « 4 moules · +2 de casse ». Aucune
 * table n'en porte, et un nombre fabriqué pour remplir un dessin devient un
 * nombre que quelqu'un finit par citer au téléphone.
 */

/** La journée d'une fiche : le jour de **service**, jamais de commande. */
export const productionWorksheetQuerySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/u, "date attendue au format AAAA-MM-JJ"),
});
export type ProductionWorksheetQuery = z.infer<typeof productionWorksheetQuerySchema>;

/**
 * **Les initiales** de qui a fait la ligne — deux lettres au crayon, ce que les
 * fournils écrivent déjà.
 *
 * Deux à trois caractères, et pas un nom : c'est la trace qui sert quand une
 * ligne manque à 7 h, pas un registre du personnel. Vides autorisées — on
 * déclare la fournée d'abord, on signe si on veut.
 */
export const workshopInitialsSchema = z
  .string()
  .trim()
  .max(3, "trois lettres au plus")
  .regex(/^[\p{L}]*$/u, "des lettres, rien d'autre");

/**
 * Une ligne de la fiche : quoi, combien, dans quel contenant, et par qui.
 *
 * L'ordre des champs suit celui de l'écran, qui est celui du geste : on déclare
 * une fournée, on lit la quantité, on lit le nom. Cette colonne de gauche ne bouge d'aucun
 * support.
 */
export interface WorkshopLine {
  readonly sku: string;
  readonly productName: string;
  readonly quantity: number;
  /**
   * L'unité de l'article (`vente-au-poids.md`, P6) : `weight` = la
   * quantité, ce qui est sorti, ce qui reste, le surplus et les fournées sont
   * des GRAMMES, et l'écran les dit « 1,25 kg ».
   */
  readonly saleUnit: OrderSaleUnit;
  /**
   * « 4 tourneuses » — la seule traduction utile d'une quantité au fournil. Là
   * où un bon de commande met un montant, la fiche met un matériel.
   *
   * `null` = aucun contenant réglé pour ce produit. La colonne reste vide : une
   * fiche qui inventerait « 1 plaque » ferait sortir la mauvaise quantité.
   */
  readonly containerLabel: string | null;
  /**
   * **La ligne est complète** : sorti ≥ quantité (D2 des fournées), lu sur
   * les seules fournées.
   */
  readonly done: boolean;
  /**
   * Les initiales de la fournée qui a COMPLÉTÉ la ligne. `null` quand la ligne
   * n'est pas complète, ou que cette fournée n'est pas signée.
   */
  readonly initials: string | null;
  /** ISO de la fournée qui a complété la ligne. `null` si elle ne l'est pas. */
  readonly doneAt: string | null;
  /** Σ des fournées non annulées. */
  readonly produced: number;
  /** `max(0, quantity − produced)`. */
  readonly remaining: number;
  /** `max(0, produced − quantity)` — « 52 / 48 » : un écart visible, pas un stock. */
  readonly surplus: number;
  /** Les fournées qui comptent, dans l'ordre de sortie ; chacune s'annule. */
  readonly batches: readonly WorkshopBatch[];
  /** Le contenant réglé, pour « + 1 plaque » ; `null` = pas de bouton rapide. */
  readonly container: WorkshopLineContainer | null;
  /**
   * **Retour en attente** (colisage K2, 2026-10-04) : Σ des pièces demandées au
   * colisage sur les fournées de la ligne, sans réponse encore. Toujours
   * comptées dans `produced`. `0` = rien en attente.
   *
   * Facultatif dans le TYPE seulement (cf. `WorkshopBatch.pendingReturn`).
   */
  readonly pendingReturn?: number;
  /**
   * **Les paliers** de la ligne (plan fournée v3, §2), dans l'ordre des heures :
   * ses tranches de production, non cumulées, de somme `quantity`. L'écart
   * entre la fiche et les besoins du jour va au **dernier** palier. Une ligne
   * sans échéance a un seul palier `before: null` ; un besoin plus pressé que la
   * première tranche garde l'heure de cette tranche. Vide sur une ligne de
   * quantité 0.
   *
   * Facultatif dans le TYPE seulement (ajouté le 2026-10-28) : le serveur
   * l'envoie toujours ; un double de test antérieur qui l'omet se lit `[]`.
   */
  readonly deadlines?: readonly WorkshopDeadline[];
  /**
   * **Le contrôle qualité** de la ligne — la pastille que la Supervision
   * montre : le verdict courant du SKU, et s'il vaut encore. `null` = jamais
   * contrôlé ce jour.
   *
   * Facultatif dans le TYPE seulement (ajouté le 2026-10-28) : le serveur
   * l'envoie toujours ; un double qui l'omet se lit `null`.
   */
  readonly quality?: QualityLineStatus | null;
  /**
   * **Le niveau de suivi de la ligne** (
   * `documentation/fournil/les-niveaux-de-suivi.md`) : celui de son
   * poste, sinon celui du fournil, tels que la journée les a figés. Servi par
   * ligne parce qu'un groupe-rayon mêle des lignes de postes différents.
   * Facultatif dans le TYPE seulement : le serveur l'envoie toujours ; un
   * double qui l'omet se lit `detailed`.
   */
  readonly trackingLevel?: ProductionTrackingLevel;
  /**
   * **Le plafond de la ligne** (`documentation/fournil/les-niveaux-de-suivi.md`) : le sorti déclaré au dernier rouge, qui survit au « traité ».
   * `null` : la ligne n'a jamais eu de rouge ce jour.
   * Facultatif dans le TYPE seulement : le serveur l'envoie toujours.
   */
  readonly ceiling?: number | null;
  /**
   * **Le reste à sortir sous le plafond** — `min(quantity, ceiling) − produced`,
   * jamais négatif : ce que « Fait » déclarerait. Sans plafond, `remaining`.
   * Facultatif dans le TYPE seulement : le serveur l'envoie toujours.
   */
  readonly remainingUnderCeiling?: number;
  /**
   * **Le problème ouvert de la ligne** — le rouge que personne n'a encore
   * marqué traité. `null` : aucun, ou traité (le plafond, lui, reste).
   * Facultatif dans le TYPE seulement : le serveur l'envoie toujours.
   */
  readonly problem?: WorkshopLineProblem | null;
  /**
   * **Ce qui presse** — les commandes du jour dont une ligne de ce SKU attend
   * le four, telles que le colisage les compte (« 1 commande attend · remise
   * 8 h 45 »), sans nom de client. `null` = aucune n'attend.
   *
   * Lu au colisage par un port que le fournil déclare (Hugo, 2026-10-28,
   * `documentation/fournil/la-fiche-d-atelier.md` §3). Facultatif dans le TYPE
   * seulement : le serveur l'envoie toujours.
   */
  readonly waitingOrders?: WorkshopWaitingOrders | null;
  /**
   * **Ce que la fiche de poste fait de la ligne** — `finishes` ou `step`.
   * Une ligne dont le produit a plusieurs postes figure dans la fiche de
   * CHACUN, avec la même quantité : le rôle dit lequel compte des pièces.
   * `null` hors d'une fiche de poste (mode boutique, « à ranger », hors
   * catalogue) et dans la liste dépréciée `ProductionWorksheetView.lines`.
   * Facultatif dans le TYPE seulement : le serveur l'envoie toujours.
   */
  readonly role?: WorkshopLineRole | null;
  /**
   * **Les postes d'étape qui n'ont pas coché** (« en attente de :
   * Boulangerie ») — les postes de la ligne qui ne la finissent pas, lus sur
   * la carte courante, dont l'étape n'est pas faite (une étape en rouge
   * attend toujours). La ligne est finie à l'œil quand `done` et que cette
   * liste est vide ; `done` garde son sens : la fournée atteint l'attendu.
   * `[]` en mode boutique, ou postes illisibles : aucune étape n'est exigée.
   * Dans l'ordre des postes. Facultatif dans le TYPE seulement : le serveur
   * l'envoie toujours.
   */
  readonly stepsPending?: readonly string[];
  /**
   * **L'étape du poste de CETTE fiche**, ** pour une ligne `role === "step"` :
   * `pending` (jamais cochée ou décochée), `done`, ou `red` — un rouge
   * attend toujours dans `stepsPending`, et c'est ce champ qui le distingue.
   * `null` sur toute autre ligne. Facultatif dans le TYPE seulement : le
   * serveur l'envoie toujours.
   */
  readonly stepState?: WorkshopStepState | null;
  /** La raison du rouge de cette étape ; `null` hors d'un rouge, ou rouge sans raison. */
  readonly stepRedReason?: string | null;
  /**
   * **Les options de l'article** sur les commandes du jour — « 4 pains de
   * campagne, dont 2 tranchés » (`plan-options-de-commande.md`, § 3.4) —,
   * additionnées par choix ; au poids, des grammes. Le compte à produire
   * n'en dépend pas. Absent ou `[]` : aucune. Facultatif dans le TYPE
   * seulement : le serveur l'envoie toujours.
   */
  readonly options?: readonly LineOptionMention[];
}

/** L'état de l'étape d'un poste sur une ligne qu'il ne finit pas. */
export const WORKSHOP_STEP_STATES = ["pending", "done", "red"] as const;
export type WorkshopStepState = (typeof WORKSHOP_STEP_STATES)[number];

/** Le rouge ouvert d'une ligne, pour le panneau « Combien est réellement sorti ? ». */
export interface WorkshopLineProblem {
  readonly id: string;
  /** Monte à chaque rouge sur la ligne. */
  readonly version: number;
  /** La quantité de la ligne au compte, au moment du rouge. */
  readonly expected: number;
  /** Le sorti déclaré : le plafond. */
  readonly produced: number;
  readonly reason: string | null;
  /** ISO 8601. */
  readonly reportedAt: string;
}

/** Les commandes qui attendent le four pour un SKU. */
export interface WorkshopWaitingOrders {
  /** Combien de commandes, ≥ 1. */
  readonly count: number;
  /** La plus proche heure de remise, `HH:mm` ; `null` = aucune heure connue. */
  readonly earliestHandover: string | null;
}

/**
 * Le libellé du groupe des SKU absents du miroir du catalogue. Un article
 * masqué, réservé à une clientèle ou retiré n'y va pas : il garde son rayon.
 */
export const SHELF_LABEL_OFF_CATALOG = "Hors catalogue";

/**
 * Le libellé du groupe quand la lecture des rayons a ÉCHOUÉ. Distinct du
 * précédent : « Hors catalogue » affirmerait que ces articles sont absents du
 * catalogue.
 */
export const SHELF_LABEL_UNKNOWN = "Rayon inconnu";

/** La clé du groupe sans rayon — aucune catégorie ne la porte. */
export const UNSHELVED_WORKSHOP_GROUP_KEY = "?";

/** Le suffixe du titre d'un groupe dont les lignes n'ont pas de poste, en mode prod. */
export const UNPLACED_GROUP_SUFFIX = " — à ranger";

/** Le préfixe de la clé d'une fiche de poste : `ws:<id du poste>`. */
export const WORKSTATION_GROUP_KEY_PREFIX = "ws:";

/**
 * Ce qu'une fiche range : un poste (mode prod), un rayon de boutique, un
 * rayon dont les produits n'ont pas de poste (mode prod), ou les SKU sans
 * rayon connu.
 */
/**
 * Ce qu'un poste fait d'une ligne, en mode prod (plan
 * `documentation/fournil/un-produit-sur-plusieurs-postes.md`, § 2.2) :
 * `finishes` — il la finit, seul son « Fait » compte des pièces ; `step` —
 * il en fait une étape, qui ne compte aucune pièce.
 */
export const WORKSHOP_LINE_ROLES = ["finishes", "step"] as const;
export type WorkshopLineRole = (typeof WORKSHOP_LINE_ROLES)[number];

export const WORKSHOP_GROUP_KINDS = ["workstation", "shelf", "unplaced", "off_catalog"] as const;
export type WorkshopGroupKind = (typeof WORKSHOP_GROUP_KINDS)[number];

/**
 * **Une fiche** : un rayon, ses deux listes, et où elle en est — tout compté au
 * serveur.
 *
 * 🔴 L'écran n'additionne rien et ne filtre rien : `pending` et `done` arrivent
 * séparées, dans l'ordre de la fiche, qui ne bouge pas quand une fournée sort.
 */
export interface WorkshopGroup {
  /**
   * L'id de la famille du référentiel, `ws:<id du poste>` pour une fiche de
   * poste, ou `UNSHELVED_WORKSHOP_GROUP_KEY`. Sert d'onglet et de préférence.
   */
  readonly key: string;
  /**
   * Le rayon racine du groupe. `null` pour une fiche de poste, des SKU hors
   * catalogue ou des rayons illisibles (`shelvesKnown: false`) : lire
   * {@link kind} pour savoir lequel.
   */
  readonly family: CatalogFamilyView | null;
  /**
   * Ce que la fiche range. Facultatif dans le TYPE pour les fixtures ; le
   * serveur l'émet toujours.
   */
  readonly kind?: WorkshopGroupKind;
  /** Le poste d'une fiche de poste ; `null` ailleurs. Émis toujours par le serveur. */
  readonly workstation?: { readonly id: string; readonly name: string } | null;
  /**
   * `true` : en mode prod, ses lignes n'ont pas de poste — un rayon ou le
   * hors catalogue, « à ranger ». Toujours `false` en mode boutique. Émis
   * toujours par le serveur.
   */
  readonly unplaced?: boolean;
  /**
   * @deprecated remplacé par {@link family} le 2026-09-26. Servi **toujours à
   * `null`** tant qu'un front déployé le lit ; retiré dans une livraison
   * suivante.
   */
  readonly category: null;
  readonly label: string;
  readonly lineCount: number;
  /** Les lignes COMPLÈTES. */
  readonly doneCount: number;
  /** Toutes lignes confondues, faites ou non. */
  readonly totalUnits: number;
  /** Ce qu'il reste à sortir : `totalUnits − doneUnits`. */
  readonly remainingUnits: number;
  /** Ce qui est sorti, `Σ min(produced, quantity)` : le surplus ne gonfle pas l'avancement. */
  readonly doneUnits: number;
  /** Toutes les lignes, dans l'ordre de la fiche — ce que le poste fixe montre. */
  readonly lines: readonly WorkshopLine[];
  /** En cours de production, dans l'ordre de la fiche — ce que le téléphone garde. */
  readonly pending: readonly WorkshopLine[];
  /** Production faite, dans l'ordre de la fiche. */
  readonly done: readonly WorkshopLine[];
  /**
   * **Les sous-catégories de la fiche** (2026-10-30), dans l'ordre du
   * référentiel — servies seulement quand le réglage « Afficher les
   * sous-catégories » est posé, absentes sinon. Les lignes sont alors déjà
   * rangées section par section ; l'écran pose un intertitre à chaque
   * changement. `key: null` = les articles rangés directement dans la racine,
   * en tête et sans intertitre.
   */
  readonly sections?: readonly WorkshopSection[];
}

/** Une sous-catégorie d'une fiche : son nom, et les SKU qui y sont rangés. */
export interface WorkshopSection {
  readonly key: string | null;
  /** `null` = la racine elle-même : pas d'intertitre. */
  readonly label: string | null;
  readonly skus: readonly string[];
}

/** Une ligne dont l'écart a changé la quantité — « seigle 30 → 42 ». */
export interface WorkshopDriftLine {
  readonly sku: string;
  readonly productName: string;
  /** `weight` : `from` et `to` sont des grammes (P6). */
  readonly saleUnit: OrderSaleUnit;
  /** Ce que la fiche affiche aujourd'hui. `0` = un article entièrement neuf. */
  readonly from: number;
  /** Ce qu'elle afficherait après retirage. */
  readonly to: number;
  /**
   * 🔴 La ligne est-elle **déjà commencée** — au moins une pièce sortie ?
   *
   * Le seul cas réellement dangereux du lot, et c'est pour lui que cette
   * structure nomme ses lignes au lieu de rendre un compteur. Depuis les
   * fournées (D2), le nom est resté et le sens s'est élargi : `produced > 0`.
   */
  readonly done: boolean;
}

/**
 * **Ce qui est arrivé depuis le tirage.** `null` = rien, ou rien à périmer.
 *
 * Il ne dit pas « des choses ont changé » : il donne un chiffre et une action,
 * comme tout bandeau de ce back-office.
 */
export interface WorkshopDrift {
  /** Combien de **commandes** sont arrivées depuis que le plan est arrêté. */
  readonly orders: number;
  /** Les pièces en plus, toutes lignes confondues — le `+18`. */
  readonly addedUnits: number;
  readonly lines: readonly WorkshopDriftLine[];
}

/**
 * La fiche d'une journée, telle que l'écran la reçoit.
 *
 * ## Les deux sources, et ce que `generatedAt` en dit
 *
 * Une journée **arrêtée** rend son instantané, et `generatedAt` porte l'heure de
 * cet arrêt — c'est le tirage, celui qu'on affiche en pied. Une journée
 * **ouverte** rend la demande du commerce, et `generatedAt` vaut `null` : rien
 * n'a été arrêté, donc il n'y a pas d'heure à donner. L'écran le dit ainsi
 * plutôt que d'écrire l'heure de la lecture, qui n'atteste de rien.
 *
 * C'est le même arbitrage que le prévisionnel — « le compte arrêté l'emporte, la
 * demande sinon » — et il vaut mieux qu'il reste le même : deux écrans du même
 * fournil qui trancheraient différemment afficheraient deux vérités le même
 * matin.
 */
export interface ProductionWorksheetView {
  /** `AAAA-MM-JJ`, la journée servie. */
  readonly date: string;
  /** L'heure du tirage. `null` = le plan n'est pas arrêté. */
  readonly generatedAt: string | null;
  /** L'heure du dernier retirage, si la journée en a connu un. */
  readonly retakenAt: string | null;
  /**
   * @deprecated depuis le 2026-09-14 — lire `groups`. Servi un déploiement de
   * plus : le front en ligne le lit (CLAUDE.md §0).
   */
  readonly lines: readonly WorkshopLine[];
  /** Toujours `null` sur une journée ouverte : rien d'arrêté ne peut périmer. */
  readonly drift: WorkshopDrift | null;
  /** Les fiches, une par rayon, dans l'ordre de la vitrine ; le groupe sans rayon en dernier. */
  readonly groups: readonly WorkshopGroup[];
  /**
   * `false` = la lecture des rayons a échoué : toutes les lignes sont dans le
   * groupe « Rayon inconnu ». La fiche reste juste, et l'écran le dit.
   */
  readonly shelvesKnown: boolean;
  /**
   * Le rangement du réglage du fournil : `shelf` (mode boutique) ou
   * `workstation` (mode prod, des fiches de poste). Facultatif dans le TYPE
   * pour les fixtures ; le serveur l'émet toujours.
   */
  readonly grouping?: ProductionGrouping;
  /**
   * `false` = en mode prod, les postes n'ont pas pu être lus : la fiche est
   * rangée par rayon, et l'écran le dit (« Les postes n'ont pas pu être lus —
   * les fiches sont rangées par rayon »). Toujours `true` en mode boutique,
   * qui ne lit pas les postes. Facultatif dans le TYPE pour les fixtures ; le
   * serveur l'émet toujours.
   */
  readonly workstationsKnown?: boolean;
  /**
   * Le nom de chaque tranche, par heure de début `HH:mm` (« 05:00 » →
   * « Matin ») : rempli en mode vagues seulement, vide sinon — la même forme
   * que `ProductionDueThresholdsView.trancheLabels`. L'écran titre un palier
   * par `trancheLabels[before] ?? « avant <heure> »`. Facultatif dans le TYPE
   * pour les fixtures ; le serveur l'émet toujours.
   */
  readonly trancheLabels?: Readonly<Record<string, string>>;
  /**
   * La journée servie, relativement à aujourd'hui **selon l'horloge du
   * serveur**. `null` = ni aujourd'hui ni demain.
   */
  readonly relativeDay: "today" | "tomorrow" | null;
}

/**
 * Ce que rend un **retirage** : combien la fiche vient d'absorber.
 *
 * `absorbed` vaut zéro quand rien n'était arrivé — une information, pas une
 * erreur, exactement comme `alreadyClosed` sur la clôture.
 */
export interface ProductionWorksheetRetake {
  readonly date: string;
  readonly absorbed: number;
  readonly retakenAt: string;
}

/**
 * **Le contenant d'un produit**, tel que le fournil le règle une fois.
 *
 * ⚠️ Ce n'est **pas** un `ProductPackaging` du PIM. Celui-là est une unité de
 * VENTE en volume — ce que le client achète d'un coup. Celui-ci est le matériel
 * du four : combien de pièces tiennent sur une tourneuse, dans un moule, sur une
 * plaque. Les confondre mettrait un conditionnement client sur une feuille
 * d'atelier, et ferait sortir la mauvaise quantité.
 *
 * D'où son emplacement : le bloc `production`, qui ne connaît le SKU que comme
 * un identifiant opaque — et n'a donc rien à joindre pour le régler.
 */
export const productionContainerSchema = z.object({
  /** Combien de pièces tiennent dans UN contenant. Zéro n'a pas de sens. */
  unitsPerContainer: z.number().int().positive("au moins une pièce par contenant"),
  /** « tourneuse », « plaque », « moule » — au singulier. */
  singular: z.string().trim().min(1).max(40),
  /**
   * Le pluriel, écrit et non dérivé. Le français ne se pluralise pas par un
   * « s » ajouté à la fin d'une règle : « plaque entière » n'en prend pas un
   * mais deux, et personne n'a envie de lire un pluraliseur dans ce dépôt.
   */
  plural: z.string().trim().min(1).max(40),
});
export type ProductionContainerRule = z.infer<typeof productionContainerSchema>;

/** Un contenant réglé, avec le SKU qu'il vise. */
export interface ProductionContainerView {
  readonly sku: string;
  readonly unitsPerContainer: number;
  readonly singular: string;
  readonly plural: string;
}
