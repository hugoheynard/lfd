import { viewerHolderIds, type CatalogViewer } from "../domain/catalog-viewer.js";
import { catalogAudienceOf, type ServableItem } from "../domain/served-to.js";
import {
  menuMarkFor,
  reservationMarkOf,
  servedToViewer,
  type CatalogReservationMark,
  type ItemReservation,
} from "../domain/served-to-viewer.js";
import type { MenuMark } from "../domain/sub-account-menu-verdict.js";
import { DECISION_COLUMNS } from "./catalog-decision-columns.js";
import { orderAccessOfRow } from "./order-access-column.js";
import { reservedVisibilityOf } from "./reserved-visibility-column.js";

/**
 * Les colonnes de décision, plus la visibilité réservée — ce que le mur lit sur
 * `catalog_item_overrides` (`plan-articles-sur-mesure.md`, § 4). Le sur mesure
 * n'y est plus depuis R3-1 (2026-11-02) : c'est un fait de la fiche, lu sur
 * `catalog_items.custom_recipe` ; `is_made_to_order` est une colonne morte.
 */
export const ACCESS_DECISION_COLUMNS = {
  ...DECISION_COLUMNS,
  reservedVisibility: true,
  orderAccess: true,
} as const;

/**
 * **Les deux questions de la réservation, dans la lecture même** (§ 5) :
 * « est-il réservé ? » (`_count`) et « à qui, parmi les sociétés de ce
 * lecteur ? » (la relation filtrée). Un `include` : le compteur d'opérations
 * (`SchemaOpsCounter`) compte un appel ORM, pas une jointure.
 *
 * Un lecteur sans société ne pose que la première : la liste filtrée sur
 * `in: []` est vide par construction.
 */
export function reservationInclude(viewer: CatalogViewer) {
  return {
    _count: { select: { reservations: true as const } },
    reservations: {
      where: { companyId: { in: [...viewerHolderIds(viewer)] } },
      select: { companyId: true as const },
    },
  };
}

/** Ce que le mur lit d'une ligne d'article. */
export interface AccessRow {
  readonly audience: string | null;
  readonly publicReviewPending: boolean;
  readonly proReviewPending: boolean;
  /** Le fait de la fiche (fil v17, § 13 D1). */
  readonly customRecipe: boolean;
  readonly override: {
    readonly isHidden: boolean;
    readonly isHiddenPublic: boolean;
    readonly reservedVisibility: string;
    readonly orderAccess: string | null;
  } | null;
  readonly _count: { readonly reservations: number };
  readonly reservations: readonly { readonly companyId: string }[];
}

/** Ce que `servedTo` et `servedToResupply` lisent d'une ligne du miroir. */
export function servableItemOf(row: AccessRow): ServableItem {
  const orderAccess = orderAccessOfRow(row);
  return {
    audience: catalogAudienceOf(row.audience),
    isHidden: row.override?.isHidden ?? false,
    isHiddenPublic: row.override?.isHiddenPublic ?? false,
    publicReviewPending: row.publicReviewPending,
    proReviewPending: row.proReviewPending,
    // Hors de « certains clients », les réservations restantes ne comptent plus.
    isReserved: orderAccess === "selected_accounts" && row._count.reservations > 0,
    isCustomRecipe: orderAccess === "selected_accounts",
    orderAccess,
  };
}

/** Le verdict du lecteur, et l'étiquette quand l'article est rendu. */
export interface ItemAccess {
  readonly verdict: "served" | "locked" | "absent";
  readonly mark: CatalogReservationMark;
  /** La carte du sous-compte (`carte-des-sites.md`, § 3.4). */
  readonly menu: MenuMark;
  /** « Équipe seulement » : ce que la saisie de l'équipe ajoute au rayon du client. */
  readonly staffOnly?: true;
}

/** Ce que la carte lit d'une ligne : ses deux SKU, et la lignée de sa famille. */
export interface AccessSubjectRow {
  readonly sku: string;
  readonly productSku: string;
}

/** `servedToViewer`, la règle du domaine, appliquée à une ligne lue. */
export function accessOf(
  row: AccessRow & AccessSubjectRow,
  viewer: CatalogViewer,
  familyPath: readonly string[],
): ItemAccess {
  const item = servableItemOf(row);
  const reservation: ItemReservation = {
    heldBy: row.reservations.map((entry) => entry.companyId),
    visibility: reservedVisibilityOf(row.override?.reservedVisibility),
  };
  const subject = { sku: row.sku, productSku: row.productSku, familyPath };
  return {
    verdict: servedToViewer(item, reservation, viewer, subject),
    mark: reservationMarkOf(item, reservation, viewer),
    menu: menuMarkFor(subject, viewer),
    ...(item.orderAccess === "staff_only" ? { staffOnly: true as const } : {}),
  };
}
