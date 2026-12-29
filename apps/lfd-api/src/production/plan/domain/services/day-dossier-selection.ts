import type { DossierPublicPickupLayout } from "@lfd/backoffice-contracts";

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
 * - `pickupTable` : le tableau des retraits particuliers, quand le format
 *   les y range ({@link tabledOrderOf}) ;
 * - `deliveryNotes` : le BL de transport derrière une fiche ;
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
  "pickupTable",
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
  pickupTable: 1,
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
 * `parts` vaut `"house"` quand personne n'a choisi : ce sont alors les
 * parties réglées pour la maison ({@link housePartsOf}). Les nommer toutes
 * n'est pas la même chose : c'est demander aussi celles que la maison retire.
 */
export interface DossierSelection {
  readonly parts: ReadonlySet<DossierPart> | "house";
  readonly groups: ReadonlySet<string> | "all";
  readonly orders: ReadonlySet<string> | "all";
  /** Absent : les nombres par défaut. */
  readonly copies?: DossierCopies;
  /** Le format des retraits particuliers forcé pour ce tirage ; absent : celui de la maison. */
  readonly layout?: DossierPublicPickupLayout;
}

/** Le nombre d'exemplaires d'une partie dans ce tirage. */
export function copiesOf(selection: DossierSelection, part: DossierPart): number {
  return selection.copies?.[part] ?? DEFAULT_DOSSIER_COPIES[part];
}

const ALL_PARTS: ReadonlySet<DossierPart> = new Set(DOSSIER_PARTS);

/**
 * Les parties du dossier de la maison : sans celles que le réglage retire
 * (`hidden`), ni les pages « par tranche horaire » quand `calendar` est faux.
 */
export function housePartsOf(
  calendar: boolean,
  hidden: readonly DossierPart[] = [],
): ReadonlySet<DossierPart> {
  return new Set(
    DOSSIER_PARTS.filter((part) => !hidden.includes(part) && (calendar || part !== "calendar")),
  );
}

/** Les parties de ce tirage : celles qu'il nomme, ou celles de la maison. */
export function partsOf(
  selection: DossierSelection,
  houseParts: ReadonlySet<DossierPart> = ALL_PARTS,
): ReadonlySet<DossierPart> {
  return selection.parts === "house" ? houseParts : selection.parts;
}

/** Le dossier entier : le papier de l'arrêt, celui qu'on archive. */
export const WHOLE_DOSSIER: DossierSelection = {
  parts: "house",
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
 * Vrai quand la sélection rend le dossier entier, aux nombres (`house`), aux
 * parties (`houseParts`) et au format des retraits particuliers
 * (`houseLayout`) de la maison — et donc le papier archivable : un tirage à
 * trois BL quand la maison en dit deux, avec les pages par tranche horaire
 * quand elle les retire, ou en tableau quand elle tire des fiches, n'est pas
 * le papier rangé.
 */
export function isWholeDossier(
  selection: DossierSelection,
  house: Readonly<Record<DossierPart, number>> = DEFAULT_DOSSIER_COPIES,
  houseParts: ReadonlySet<DossierPart> = ALL_PARTS,
  houseLayout: DossierPublicPickupLayout = "sheets",
): boolean {
  const parts = partsOf(selection, houseParts);
  return (
    (selection.layout ?? houseLayout) === houseLayout &&
    DOSSIER_PARTS.every(
      (part) =>
        parts.has(part) === houseParts.has(part) &&
        (!parts.has(part) || (selection.copies?.[part] ?? house[part]) === house[part]),
    ) &&
    selection.groups === "all" &&
    selection.orders === "all"
  );
}

/** Le format des retraits particuliers de ce tirage : celui qu'il force, sinon celui de la maison. */
export function layoutOf(
  selection: DossierSelection,
  houseLayout: DossierPublicPickupLayout,
): DossierPublicPickupLayout {
  return selection.layout ?? houseLayout;
}

/**
 * Vrai quand la commande va au **tableau des retraits particuliers** plutôt
 * qu'en fiche (décidé par Hugo le 2026-12-19) : aux formats en tableau, une
 * commande de particulier (`clientele = public`) en retrait. Une livraison
 * garde sa fiche — le livreur a besoin de l'adresse —, et une commande dont
 * la clientèle est inconnue (figée avant la colonne) aussi : on ne devine pas.
 */
export function tabledOrderOf(
  order: Pick<ProductionOrderSnapshot, "clientele" | "fulfillmentMethod">,
  layout: DossierPublicPickupLayout,
): boolean {
  return (
    layout !== "sheets" && order.clientele === "public" && order.fulfillmentMethod === "pickup"
  );
}

/** Le tableau est suivi des BL de ses commandes (décidé par Hugo le 2026-12-29). */
export function tableHasNotes(layout: DossierPublicPickupLayout): boolean {
  return layout === "table_and_notes";
}

/**
 * Les commandes dont le BL s'imprime : toutes, sauf celles que le tableau range
 * au format `table` ; `table_and_notes` les tire derrière lui. C'est ce que le tirage et l'e-mail attendent du
 * commerce avant de partir — le BL d'une commande du tableau naît quand même,
 * seule son impression saute.
 */
export function sheetOrderIdsOf(
  orders: readonly Pick<ProductionOrderSnapshot, "orderId" | "clientele" | "fulfillmentMethod">[],
  layout: DossierPublicPickupLayout,
): readonly string[] {
  return orders
    .filter((order) => tableHasNotes(layout) || !tabledOrderOf(order, layout))
    .map((order) => order.orderId);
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
