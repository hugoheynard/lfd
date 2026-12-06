import type { ProductionOrderSnapshot } from "../../../day/index.js";
import type { DossierRecapGroup } from "./day-dossier.js";
import { DossierSelectionUnknownError } from "../errors/dossier-selection-errors.js";

/**
 * **Une partie du dossier** — ce que la fenêtre d'impression coche. Chaque
 * partie se dessine avec la fonction du dossier complet : choisir n'est pas
 * redessiner.
 *
 * - `cover` : la couverture ;
 * - `recap` : le total à produire d'un rayon (ou d'un poste) ;
 * - `calendar` : sa page « par tranche horaire » ;
 * - `orders` : la fiche de chaque commande ;
 * - `deliveryNotes` : le BL de transport derrière elle ;
 * - `resupplies` : la fiche de chaque réassort ;
 * - `functionSheets` : les fiches de fonction des événements du jour ;
 * - `crates` : la récupération de contenant, la dernière page.
 */
export type DossierPart = (typeof DOSSIER_PARTS)[number];

/** Toutes les parties, dans l'ordre du papier. */
export const DOSSIER_PARTS = [
  "cover",
  "recap",
  "calendar",
  "orders",
  "deliveryNotes",
  "resupplies",
  "functionSheets",
  "crates",
] as const;

/**
 * **Le nombre d'exemplaires d'une partie** : chaque document de la partie
 * (une fiche, un BL, une page de total) se répète d'affilée, si bien qu'un
 * bon et ses copies restent ensemble au paquet. Une partie absente garde son
 * nombre par défaut.
 */
export type DossierCopies = Readonly<Partial<Record<DossierPart, number>>>;

/** Le BL s'imprime en deux exemplaires (décidé par Hugo le 2026-11-25), le reste en un. */
export const DEFAULT_DOSSIER_COPIES: Readonly<Record<DossierPart, number>> = {
  cover: 1,
  recap: 1,
  calendar: 1,
  orders: 1,
  deliveryNotes: 2,
  resupplies: 1,
  functionSheets: 1,
  crates: 1,
};

/** Au-delà, c'est une faute de frappe, pas un tirage. */
export const MAX_DOSSIER_COPIES = 5;

/**
 * **Ce qu'on tire du dossier.** `groups` nomme des rayons ou des postes par
 * leur libellé — c'est la clé que la page « par tranche horaire » partage
 * avec son total ; `orders` nomme des commandes par leur identifiant.
 */
export interface DossierSelection {
  readonly parts: ReadonlySet<DossierPart>;
  readonly groups: ReadonlySet<string> | "all";
  readonly orders: ReadonlySet<string> | "all";
  /** Absent : les nombres par défaut. */
  readonly copies?: DossierCopies;
}

/** Le nombre d'exemplaires d'une partie dans ce tirage. */
export function copiesOf(selection: DossierSelection, part: DossierPart): number {
  return selection.copies?.[part] ?? DEFAULT_DOSSIER_COPIES[part];
}

/** Le dossier entier : le papier de l'arrêt, celui qu'on archive. */
export const WHOLE_DOSSIER: DossierSelection = {
  parts: new Set(DOSSIER_PARTS),
  groups: "all",
  orders: "all",
};

/**
 * Les exemplaires de la maison (`house`), complétés par ceux que le tirage
 * choisit : le rendu lit alors un nombre pour chaque partie.
 */
export function withHouseCopies(
  selection: DossierSelection,
  house: Readonly<Record<DossierPart, number>>,
): DossierSelection {
  return { ...selection, copies: { ...house, ...selection.copies } };
}

/**
 * Vrai quand la sélection rend le dossier entier, aux nombres de la maison
 * (`house`) — et donc le papier archivable : un tirage à trois BL quand la
 * maison en dit deux n'est pas le papier rangé.
 */
export function isWholeDossier(
  selection: DossierSelection,
  house: Readonly<Record<DossierPart, number>> = DEFAULT_DOSSIER_COPIES,
): boolean {
  return (
    DOSSIER_PARTS.every(
      (part) =>
        selection.parts.has(part) && (selection.copies?.[part] ?? house[part]) === house[part],
    ) &&
    selection.groups === "all" &&
    selection.orders === "all"
  );
}

/**
 * Les commandes choisies, filtrées **avant** le montage : la couverture et
 * les totaux comptent alors la sélection, jamais le jour entier présenté
 * comme tel.
 *
 * @throws {DossierSelectionUnknownError} une commande demandée n'est pas dans
 * la journée — l'imprimer en silence sans elle laisserait croire qu'elle y est.
 */
export function selectedOrders(
  orders: readonly ProductionOrderSnapshot[],
  selection: DossierSelection,
): readonly ProductionOrderSnapshot[] {
  const wanted = selection.orders;
  if (wanted === "all") {
    return orders;
  }
  const known = new Set(orders.map((order) => order.orderId));
  const missing = [...wanted].filter((orderId) => !known.has(orderId));
  if (missing.length > 0) {
    throw new DossierSelectionUnknownError("commande", missing);
  }
  return orders.filter((order) => wanted.has(order.orderId));
}

/**
 * Les rayons ou postes choisis, filtrés **après** le montage : un rayon garde
 * ses totaux, seules les pages des autres disparaissent.
 *
 * @throws {DossierSelectionUnknownError} un rayon demandé n'est pas au dossier.
 */
export function selectedRecap(
  recap: readonly DossierRecapGroup[],
  selection: DossierSelection,
): readonly DossierRecapGroup[] {
  const wanted = selection.groups;
  if (wanted === "all") {
    return recap;
  }
  const known = new Set(recap.map((group) => group.label));
  const missing = [...wanted].filter((label) => !known.has(label));
  if (missing.length > 0) {
    throw new DossierSelectionUnknownError("rayon ou poste", missing);
  }
  return recap.filter((group) => wanted.has(group.label));
}

/**
 * La mention d'en-tête d'un tirage partiel en commandes (« sélection : 3
 * commandes sur 14 »), `null` quand toutes y sont : un total d'une sélection
 * ne doit jamais se lire comme celui du jour.
 */
export function selectionNotice(selected: number, ofDay: number): string | null {
  if (selected === ofDay) {
    return null;
  }
  const word = selected > 1 ? "commandes" : "commande";
  return `sélection : ${String(selected)} ${word} sur ${String(ofDay)}`;
}
