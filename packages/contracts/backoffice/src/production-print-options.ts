import type { DossierPublicPickupLayout, ProductionGrouping } from "./production-settings.js";

/**
 * **Une partie du dossier du jour** — ce que la fenêtre d'impression coche
 * (`documentation/fournil/dossier-prod-du-jour.md`).
 *
 * - `cover` : la couverture ;
 * - `recap` : le total à produire d'un rayon (ou d'un poste) ;
 * - `calendar` : sa page « par tranche horaire » ;
 * - `orders` : la fiche de chaque commande ;
 * - `pickupTable` : le tableau des retraits particuliers, une ligne par
 *   commande, quand la maison (ou le tirage) choisit ce format ;
 * - `deliveryNotes` : le BL de transport derrière elle ;
 * - `resupplies` : la fiche de chaque réassort ;
 * - `functionSheets` : les fiches de fonction des événements du jour ;
 * - `crates` : la récupération de contenant, la dernière page.
 */
export type ProductionDossierPart =
  | "cover"
  | "recap"
  | "calendar"
  | "orders"
  | "pickupTable"
  | "deliveryNotes"
  | "resupplies"
  | "functionSheets"
  | "crates";

/**
 * **Le nombre d'exemplaires de chaque partie** : chaque document de la partie
 * (une fiche, un BL, une page de total) se répète d'affilée. Une partie
 * absente garde son nombre par défaut — un pour toutes, deux pour le BL. Le
 * serveur refuse moins de 1 et plus de 5.
 */
export type ProductionDossierCopies = Readonly<Partial<Record<ProductionDossierPart, number>>>;

/** Une commande que la fenêtre propose de cocher. */
export interface PrintOptionOrder {
  readonly orderId: string;
  readonly reference: string;
  readonly customerLabel: string;
}

/** Une impression provisoire de la journée, telle que la fenêtre la liste. */
export interface PrintOptionRun {
  readonly id: string;
  readonly run: number;
  /** ISO 8601. */
  readonly printedAt: string;
  /** « Prénom Nom », `null` : fiche inconnue ou sans nom. */
  readonly printedByName: string | null;
  /**
   * Une fiche de fonction imprimée par ce tirage a été remplacée ou retirée
   * depuis : « fiche de fonction remplacée depuis l'impression #N ».
   */
  readonly functionSheetsReplaced: boolean;
}

/** Une fiche de fonction en vigueur ce jour, que le dossier joint à la fin. */
export interface PrintOptionFunctionSheet {
  readonly sheetId: string;
  readonly fileName: string;
  readonly eventName: string;
}

/**
 * **L'état de la fenêtre d'impression du dossier**
 * (`GET /admin/production/batch/:date/print-options`).
 *
 * - `arrested` : le plan est arrêté — la fenêtre imprime des parties du
 *   dossier figé ; sinon, elle tire une impression provisoire ;
 * - `grouping` et `groups` : rayons (`shelf`) ou postes (`workstation`) du
 *   jour, dans l'ordre du dossier ;
 * - `orders` : celles du dossier figé, ou celles que l'arrêt figerait ;
 * - `prints` : les impressions provisoires du jour, par numéro croissant ;
 * - `changedSinceLast` : les commandes ont bougé au commerce depuis la
 *   dernière impression provisoire — toujours `false` sans impression, ou une
 *   fois le plan arrêté ;
 * - `functionSheets` : les fiches de fonction en vigueur du jour — la partie
 *   « Fiches de fonction » se coche par défaut quand il y en a. Toujours
 *   servi ; optionnel tant que la fenêtre ne le lit pas.
 */
export interface ProductionPrintOptionsView {
  readonly arrested: boolean;
  readonly grouping: ProductionGrouping;
  readonly groups: readonly string[];
  readonly orders: readonly PrintOptionOrder[];
  readonly prints: readonly PrintOptionRun[];
  readonly changedSinceLast: boolean;
  readonly functionSheets: readonly PrintOptionFunctionSheet[];
  /**
   * Les exemplaires de la maison (Réglages › Production) : la fenêtre en part,
   * et un tirage qui s'en écarte est un extrait. Facultatif dans le TYPE pour
   * les fixtures ; le serveur l'émet toujours.
   */
  readonly defaultCopies?: Readonly<Record<ProductionDossierPart, number>>;
  /**
   * Les parties du dossier de la maison (Réglages › Production) : la fenêtre
   * les coche à l'ouverture, et un tirage qui s'en écarte est un extrait.
   * Facultatif dans le TYPE pour les fixtures ; le serveur l'émet toujours.
   */
  readonly defaultParts?: readonly ProductionDossierPart[];
}

/** Les commandes d'une impression provisoire : toutes, depuis le tirage `run`, ou cochées. */
export type ProvisionalPrintOrders =
  | { readonly kind: "all" }
  | { readonly kind: "since"; readonly run: number }
  | { readonly kind: "chosen"; readonly orderIds: readonly string[] };

/**
 * **Le corps d'une impression provisoire**
 * (`POST /admin/production/batch/:date/provisional-print`, par intention).
 * `groups` : `"all"`, ou les libellés de rayons ou de postes cochés.
 */
export interface ProvisionalPrintPayload {
  readonly parts: readonly ProductionDossierPart[];
  readonly groups: "all" | readonly string[];
  readonly orders: ProvisionalPrintOrders;
  /** Absent : les nombres par défaut. */
  readonly copies?: ProductionDossierCopies;
  /**
   * Le format des retraits particuliers pour ce tirage ; absent : celui de la
   * maison. Un tirage qui s'en écarte est un extrait, jamais archivé.
   */
  readonly layout?: DossierPublicPickupLayout;
}
