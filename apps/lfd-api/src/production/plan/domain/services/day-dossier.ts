import { type CatalogFamilyView } from "@lfd/contracts";
import {
  compareDossierSheets,
  type DossierLineOrder,
  type DossierPublicPickupLayout,
  type DossierSheetOrder,
  type WorkshopLineRole,
  resupplyTitleOf,
} from "@lfd/backoffice-contracts";
import type { SaleUnit } from "@lfd/money";

import type { ProductionLineOption } from "../../../channels/commerce/day-orders.reader.js";
import { summedLineOptions } from "../../../channels/commerce/line-options-sum.js";
import type {
  ProductionLineSnapshot,
  ProductionOrderSnapshot,
  ProductionResupplySnapshot,
} from "../../../day/index.js";
import {
  dossierSheetHeadOf,
  groupingOf,
  sectionOrdered,
  type GroupingSource,
  type ProductionGroup,
} from "../../../shared/print/index.js";
import { type PickupTableSite, pickupTableOf } from "./day-dossier-pickup-table.js";
import { tabledOrderOf, tableHasNotes } from "./day-dossier-selection.js";

/**
 * **Le dossier du jour** — ce que le fournil imprime le soir de l'arrêt :
 * le récapitulatif par rayon (les fiches de poste, réassorts compris), puis
 * un bon par commande et un bon par réassort.
 *
 * C'est le même papier que l'impression de l'écran
 * (`lfd-backoffice-frontend/…/previsionnel/dossier-du-jour/`, recopié le
 * 2026-10-06 de `production-recap.ts`) : mêmes rayons dans l'ordre du
 * référentiel, et dans un rayon l'ordre du réglage ({@link DossierLineOrder}) :
 * le plus gros d'abord, à quantité égale par nom, ou l'alphabet.
 * Une différence, voulue : il se lit dans ce que la journée a **figé**, pas
 * dans le lot vivant du commerce — le papier envoyé à l'arrêt doit dire ce
 * qu'on a arrêté.
 *
 * Fonction pure : les rayons sont passés par l'appelant, `null` si leur
 * lecture a échoué (tout tombe alors dans « Rayon inconnu », jamais « Hors
 * catalogue », qui affirmerait des articles absents du catalogue).
 */

/** Un produit à fabriquer, commandes et réassorts confondus. */
export interface DossierRecapLine {
  readonly sku: string;
  readonly productName: string;
  /**
   * Le TOTAL que le poste enfourne : commandes + réassorts (R3d-bis). Des
   * grammes si `saleUnit = "weight"` (P6) — un seul article, une seule unité.
   */
  readonly quantity: number;
  readonly saleUnit: SaleUnit;
  /** Sur combien de commandes il se répartit : 240 en 3 fois n'est pas 240 en 40. */
  readonly orderCount: number;
  /**
   * Dont réassort — un détail du total, jamais à part de lui ; dans l'unité de
   * la ligne (des grammes au poids).
   */
  readonly resupplyQuantity: number;
  /** Sur combien de lignes de réassort : un réassort au poids compte pour une pièce (P6). */
  readonly resupplyCount: number;
  /**
   * Les options des commandes sur cet article, additionnées (« dont 12
   * tranché ») ; absent = aucune. Un détail du total, qui ne le change pas.
   */
  readonly options?: readonly ProductionLineOption[];
}

/** Un rayon du récapitulatif — la fiche de poste. */
export interface DossierRecapGroup {
  readonly label: string;
  /**
   * Le total du rayon ou du poste en pièces, réassorts compris — un article
   * au poids compte pour un. Une somme PAR POSTE : la charge de la fiche.
   */
  readonly quantity: number;
  /**
   * Dont réassort, en PIÈCES : un article au poids y compte pour une ligne de
   * réassort, jamais ses grammes — pièces et grammes ne s'additionnent pas
   * (P6, `documentation/pricing/vente-au-poids.md`). Les grammes se lisent
   * sur la ligne.
   */
  readonly resupplyQuantity: number;
  readonly lines: readonly DossierRecapLine[];
  /**
   * Les intertitres de sous-catégorie (réglage « Afficher les
   * sous-catégories », 2026-10-30) : le SKU de la première ligne de chaque
   * sous-catégorie → son nom. Absent quand le réglage est éteint.
   */
  readonly intertitles?: ReadonlyMap<string, string>;
  /**
   * SKU → « étape » ou « finit » (plan
   * `documentation/fournil/un-produit-sur-plusieurs-postes.md`, point 13) :
   * pour les seuls produits rangés sous plusieurs postes, comme l'écran ;
   * seul, son poste le finit sans le dire. Vide hors du mode prod.
   */
  readonly roles: ReadonlyMap<string, WorkshopLineRole>;
}

/** Le dossier, prêt à mettre en page. */
export interface DayDossier {
  /**
   * Les fiches de poste, par rayon : commandes + réassorts (R3d-bis, Hugo
   * 2026-10-21 — « que ça passe quand même dans le compte total »).
   */
  readonly recap: readonly DossierRecapGroup[];
  /**
   * Toutes les commandes, dans l'ordre des fiches du réglage : deux tirages
   * rendent la même pile. Celles du tableau des retraits particuliers y sont
   * (la couverture les compte) ; seule leur fiche ne s'imprime pas.
   */
  readonly sheets: readonly ProductionOrderSnapshot[];
  /**
   * Le tableau des retraits particuliers, un point de retrait par page ; vide
   * au format `sheets`.
   */
  readonly pickupTable: readonly PickupTableSite[];
  /** Les BL des commandes du tableau le suivent (`table_and_notes`). Absent : non. */
  readonly pickupTableNotes?: boolean;
  /** Un bon par réassort, par point puis par identifiant — même raison. */
  readonly resupplySheets: readonly ProductionResupplySnapshot[];
  /**
   * Toutes les pièces à enfourner, réassorts compris — une somme GÉNÉRALE,
   * comptée une fois par produit : en mode prod, une ligne à plusieurs postes
   * figure dans plusieurs fiches du récapitulatif, et la somme des fiches la
   * compterait deux fois (`documentation/fournil/un-produit-sur-plusieurs-postes.md`,
   * § 2.2).
   */
  readonly pieces: number;
  /** Dont réassort, en pièces — la même règle que le rayon. */
  readonly resupplyPieces: number;
}

interface Tally {
  readonly productName: string;
  readonly saleUnit: SaleUnit;
  quantity: number;
  orderCount: number;
  resupplyQuantity: number;
  resupplyCount: number;
  readonly options: ProductionLineOption[];
}

/** Monte le dossier d'une journée à partir de ses commandes et réassorts figés, rangé par rayon. */
export function dayDossierOf(
  orders: readonly ProductionOrderSnapshot[],
  shelves: ReadonlyMap<string, CatalogFamilyView> | null,
  resupplies: readonly ProductionResupplySnapshot[] = [],
  /** Le réglage « Afficher les sous-catégories » (2026-10-30). */
  showSubcategories = false,
): DayDossier {
  return dayDossierFrom(orders, { mode: "shelf", shelves }, resupplies, showSubcategories);
}

/**
 * Monte le dossier dans le mode du réglage (plan
 * `documentation/fournil/les-postes-du-fournil.md`, § 3.4) : par rayon comme
 * {@link dayDossierOf}, ou par poste — un poste prend la place d'un rayon.
 */
export function dayDossierFrom(
  orders: readonly ProductionOrderSnapshot[],
  source: GroupingSource,
  resupplies: readonly ProductionResupplySnapshot[] = [],
  showSubcategories = false,
  lineOrder: DossierLineOrder = "quantity",
  sheetOrder: DossierSheetOrder = "reference",
  /** Le format des retraits particuliers (2026-12-19) : `table` et `table_and_notes` les sortent des fiches. */
  pickupLayout: DossierPublicPickupLayout = "sheets",
): DayDossier {
  const tallies = talliesOf(orders, resupplies);
  const compare = LINE_ORDERS[lineOrder];
  const recap = recapOf(tallies, source, showSubcategories, compare);
  return {
    recap,
    sheets: sheetsIn(orders, sheetOrder),
    pickupTable: pickupTableOf(orders.filter((order) => tabledOrderOf(order, pickupLayout))),
    pickupTableNotes: tableHasNotes(pickupLayout),
    resupplySheets: [...resupplies].sort(
      (left, right) =>
        siteLabelOf(left).localeCompare(siteLabelOf(right), "fr") ||
        compareCodes(left.resupplyId, right.resupplyId),
    ),
    // Sur les produits, jamais sur les fiches : une ligne à deux postes est
    // dans deux fiches, et ses pièces ne s'enfournent qu'une fois.
    pieces: tallies.reduce((sum, line) => sum + recapPieces(line), 0),
    resupplyPieces: tallies.reduce((sum, line) => sum + recapResupplyPieces(line), 0),
  };
}

/**
 * Les fiches de commande dans l'ordre réglé, lues sur ce qu'elles impriment :
 * le nom en tête, et le début de la fenêtre (sinon sa fin). Une commande figée
 * avant le bloc du bon n'a que son échéance.
 */
function sheetsIn(
  orders: readonly ProductionOrderSnapshot[],
  order: DossierSheetOrder,
): readonly ProductionOrderSnapshot[] {
  return orders
    .map((sheet) => {
      const window = sheet.sheetDetails?.window ?? null;
      const dueAt = sheet.sheetDetails === null ? sheet.dueAt : (window?.start ?? window?.end);
      const name = dossierSheetHeadOf(sheet).title;
      return { sheet, key: { reference: sheet.reference, name, dueAt: dueAt ?? null } };
    })
    .sort((left, right) => compareDossierSheets(order, left.key, right.key))
    .map(({ sheet }) => sheet);
}

/** Le nom du point ; un point sans nom figé se dit par son identifiant — rien d'autre n'est sûr. */
export function siteLabelOf(resupply: ProductionResupplySnapshot): string {
  return resupply.siteLabel ?? resupply.siteId;
}

/** Le titre du bon (R1g) : « Vitrine du matin — Village », ou « Réassort Village » sans nom. */
export function resupplySheetTitleOf(resupply: ProductionResupplySnapshot): string {
  const site = siteLabelOf(resupply);
  return resupplyTitleOf(resupply.name, site, `Réassort ${site}`);
}

function talliesOf(
  orders: readonly ProductionOrderSnapshot[],
  resupplies: readonly ProductionResupplySnapshot[],
): readonly DossierRecapLine[] {
  const bySku = new Map<string, Tally>();
  const add = (line: ProductionLineSnapshot, fromOrder: boolean): void => {
    const { sku, productName, quantity, saleUnit } = line;
    const tally = bySku.get(sku) ?? {
      productName,
      saleUnit,
      quantity: 0,
      orderCount: 0,
      resupplyQuantity: 0,
      resupplyCount: 0,
      options: [],
    };
    bySku.set(sku, tally);
    tally.quantity += quantity;
    tally.options.push(...(line.options ?? []));
    if (fromOrder) {
      tally.orderCount += 1;
    } else {
      tally.resupplyQuantity += quantity;
      tally.resupplyCount += 1;
    }
  };
  for (const order of orders) {
    for (const line of order.lines) {
      add(line, true);
    }
  }
  for (const resupply of resupplies) {
    for (const line of resupply.lines) {
      add(line, false);
    }
  }
  return [...bySku].map(([sku, { options, ...tally }]) => ({
    sku,
    ...tally,
    ...(options.length === 0 ? {} : { options: summedLineOptions(options) }),
  }));
}

function recapOf(
  lines: readonly DossierRecapLine[],
  source: GroupingSource,
  showSubcategories: boolean,
  compare: LineCompare,
): readonly DossierRecapGroup[] {
  const groups = groupingOf(lines, (line) => line.sku, source);
  const stations = new Map<string, number>();
  for (const group of groups) {
    for (const sku of group.roles.keys()) {
      stations.set(sku, (stations.get(sku) ?? 0) + 1);
    }
  }
  return groups.map((group) => ({
    ...recapGroupOf(group, showSubcategories, compare),
    roles: new Map([...group.roles].filter(([sku]) => (stations.get(sku) ?? 0) > 1)),
  }));
}

/** Un groupe du rangement, en fiche de poste du récapitulatif. */
function recapGroupOf(
  group: ProductionGroup<DossierRecapLine>,
  showSubcategories: boolean,
  compare: LineCompare,
): Omit<DossierRecapGroup, "roles"> {
  if (!showSubcategories || group.kind === "off_catalog") {
    return groupOf(group.title, [...group.lines].sort(compare));
  }
  const ordered = sectionOrdered(group.sections, compare);
  const intertitles = new Map<string, string>();
  for (const section of group.sections) {
    const first = [...section.items].sort(compare)[0];
    if (section.family !== null && first !== undefined) {
      intertitles.set(first.sku, section.family.name);
    }
  }
  return { ...groupOf(group.title, ordered), intertitles };
}

/**
 * Le plus gros d'abord — c'est par lui que le fournil commence ; à égalité, par
 * nom. Un article au poids pèse une ligne dans ce tri comme dans le total
 * (P6) : ses grammes ne se comparent pas à des pièces.
 */
function biggestFirst(left: DossierRecapLine, right: DossierRecapLine): number {
  return (
    recapPieces(right) - recapPieces(left) ||
    left.productName.localeCompare(right.productName, "fr")
  );
}

/** Par nom, accents et casse du français ; le SKU départage deux noms égaux. */
function alphabetical(left: DossierRecapLine, right: DossierRecapLine): number {
  return (
    left.productName.localeCompare(right.productName, "fr") || compareCodes(left.sku, right.sku)
  );
}

type LineCompare = (left: DossierRecapLine, right: DossierRecapLine) => number;

/** L'ordre d'un rayon, ou d'une sous-catégorie quand elles s'affichent. */
const LINE_ORDERS: Readonly<Record<DossierLineOrder, LineCompare>> = {
  quantity: biggestFirst,
  alphabetical,
};

/** Une fiche de poste ; `sorted` est déjà dans l'ordre du papier. */
function groupOf(
  label: string,
  sorted: readonly DossierRecapLine[],
): Omit<DossierRecapGroup, "roles"> {
  return {
    label,
    quantity: sorted.reduce((sum, line) => sum + recapPieces(line), 0),
    resupplyQuantity: sorted.reduce((sum, line) => sum + recapResupplyPieces(line), 0),
    lines: sorted,
  };
}

/**
 * Ce qu'un produit du récapitulatif pèse en pièces : ses pièces, ou — au
 * poids — une par commande et une par réassort qui le portent (P6). C'est la
 * règle ligne à ligne de `linePieces` sommée sur l'article, sans quoi
 * l'en-tête du dossier et l'e-mail (`dossierCountsOf`, qui compte ligne à
 * ligne, réassorts compris) diraient deux totaux.
 */
export function recapPieces(line: DossierRecapLine): number {
  return line.saleUnit === "weight" ? line.orderCount + line.resupplyCount : line.quantity;
}

/**
 * La part de réassort d'un produit, en pièces : ses pièces de réassort, ou —
 * au poids — une par ligne de réassort. Régression : « dont N de réassort »
 * additionnait les grammes d'un réassort au poids aux pièces du rayon
 * (bâti des restes du circuit du jour J, 2026-11-02).
 */
export function recapResupplyPieces(line: DossierRecapLine): number {
  return line.saleUnit === "weight" ? line.resupplyCount : line.resupplyQuantity;
}

/** Ordre des codes, indépendant de la langue de l'hôte. */
function compareCodes(left: string, right: string): number {
  if (left === right) {
    return 0;
  }
  return left < right ? -1 : 1;
}
