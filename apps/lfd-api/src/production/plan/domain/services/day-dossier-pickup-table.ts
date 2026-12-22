import { compareDossierSheets } from "@lfd/backoffice-contracts";
import type { SaleUnit } from "@lfd/money";

import type { ProductionOrderSnapshot } from "../../../day/index.js";
import { dossierSheetHeadOf, lineFigure, lineMentions } from "../../../shared/print/index.js";

/**
 * **Le tableau des retraits particuliers** — ce que la page dit, sans mise en
 * page (décidé par Hugo le 2026-12-19,
 * `documentation/fournil/dossier-prod-du-jour.md`). Une ligne par commande,
 * un point de retrait par page ; aucun montant, aucun QR. Fonctions pures :
 * le dessin vit dans `day-dossier-pickup-table-pdf.ts`.
 *
 * Ce qu'une commande figée ne porte pas (téléphone, règlement, fenêtre) est
 * omis, jamais deviné : la case reste vide.
 */

/** Un article de la case « Commande » : « 2 Bûche chocolat », ses options dessous. */
export interface PickupTableLine {
  /** « 2 » ou « 1,25 kg » : la quantité dans son unité. */
  readonly figure: string;
  readonly productName: string;
  /** « Tranchage : tranché », `""` sans option. */
  readonly options: string;
}

/** Une commande, une ligne du tableau. */
export interface PickupTableRow {
  readonly orderId: string;
  readonly reference: string;
  /** Le nom en tête de la fiche : celui qu'on écrit sur le sac. */
  readonly customerName: string;
  /** « 09:30 », « 09:30 – 10:00 », « avant 10:00 » ; `""` sans heure. */
  readonly time: string;
  /** Le téléphone en entier, `""` quand la commande n'en a figé aucun. */
  readonly phone: string;
  readonly lines: readonly PickupTableLine[];
  /** La note du client, `null` sans note. */
  readonly note: string | null;
  /** Le libellé du commerce (« À régler »…), `null` : case vide. */
  readonly settlement: string | null;
}

/** Un produit du récapitulatif d'un point de retrait : « Bûche chocolat ×14 ». */
export interface PickupTableProduct {
  readonly sku: string;
  readonly productName: string;
  /** Des pièces, ou des grammes au poids. */
  readonly quantity: number;
  readonly saleUnit: SaleUnit;
}

/** Un point de retrait : sa page, ses lignes dans l'ordre, ce qu'il faut y préparer. */
export interface PickupTableSite {
  readonly label: string;
  readonly rows: readonly PickupTableRow[];
  readonly products: readonly PickupTableProduct[];
}

/** Le nom d'un point de retrait sans nom figé. */
const UNNAMED_SITE = "Point de retrait sans nom";

/**
 * Range les commandes du tableau : par point de retrait (son nom, puis son
 * identifiant), puis de l'heure la plus tôt à la plus tardive — sans heure en
 * dernier —, puis par client et par référence, pour que deux tirages rendent
 * la même page.
 */
export function pickupTableOf(
  orders: readonly ProductionOrderSnapshot[],
): readonly PickupTableSite[] {
  const sites = new Map<
    string,
    { label: string; siteId: string; orders: ProductionOrderSnapshot[] }
  >();
  for (const order of orders) {
    const label = order.destination === "" ? (order.siteId ?? UNNAMED_SITE) : order.destination;
    const siteId = order.siteId ?? "";
    const key = `${label}\u0000${siteId}`;
    const site = sites.get(key) ?? { label, siteId, orders: [] };
    site.orders.push(order);
    sites.set(key, site);
  }
  return [...sites.values()]
    .sort(
      (left, right) =>
        left.label.localeCompare(right.label, "fr") || compareText(left.siteId, right.siteId),
    )
    .map((site) => ({
      label: site.label,
      rows: rowsOf(site.orders),
      products: productsOf(site.orders),
    }));
}

function rowsOf(orders: readonly ProductionOrderSnapshot[]): readonly PickupTableRow[] {
  return orders
    .map((order) => ({ order, row: rowOf(order) }))
    .sort((left, right) =>
      compareDossierSheets(
        "due_time_customer",
        sortKeyOf(left.order, left.row),
        sortKeyOf(right.order, right.row),
      ),
    )
    .map(({ row }) => row);
}

/** L'heure du tri : le début de la fenêtre, sinon sa fin ; l'échéance d'une commande figée sans bon. */
function sortKeyOf(order: ProductionOrderSnapshot, row: PickupTableRow) {
  const window = order.sheetDetails?.window ?? null;
  const dueAt = order.sheetDetails === null ? order.dueAt : (window?.start ?? window?.end ?? null);
  return { reference: row.reference, name: row.customerName, dueAt };
}

function rowOf(order: ProductionOrderSnapshot): PickupTableRow {
  const details = order.sheetDetails;
  return {
    orderId: order.orderId,
    reference: order.reference,
    customerName: dossierSheetHeadOf(order).title,
    time: timeOf(order),
    phone: details?.customerPhone ?? "",
    lines: order.lines.map((line) => ({
      figure: lineFigure(line),
      productName: line.productName,
      options: lineMentions.optionsOf(line, line.options ?? []),
    })),
    note: details === null || details.note === "" ? null : details.note,
    settlement: details?.settlement?.label ?? null,
  };
}

/** L'heure convenue, telle que la colonne l'écrit. */
function timeOf(order: ProductionOrderSnapshot): string {
  if (order.sheetDetails === null) {
    return order.dueAt ?? "";
  }
  const window = order.sheetDetails.window;
  if (window === null) {
    return "";
  }
  if (window.start === null) {
    return `avant ${window.end}`;
  }
  return window.start === window.end ? window.start : `${window.start} – ${window.end}`;
}

/** Ce qu'il faut préparer pour le point, un produit par SKU, par nom. */
function productsOf(orders: readonly ProductionOrderSnapshot[]): readonly PickupTableProduct[] {
  const bySku = new Map<string, PickupTableProduct>();
  for (const line of orders.flatMap((order) => order.lines)) {
    const known = bySku.get(line.sku);
    bySku.set(line.sku, {
      sku: line.sku,
      productName: known?.productName ?? line.productName,
      quantity: (known?.quantity ?? 0) + line.quantity,
      saleUnit: line.saleUnit,
    });
  }
  return [...bySku.values()].sort(
    (left, right) =>
      left.productName.localeCompare(right.productName, "fr") || compareText(left.sku, right.sku),
  );
}

/**
 * « Bûche chocolat ×14 · Pain de campagne ×9 » — au poids, la quantité dans
 * son unité (« Comté 1,25 kg ») : des grammes ne s'écrivent pas en pièces.
 */
export function pickupTableSummaryOf(products: readonly PickupTableProduct[]): string {
  return products
    .map((product) =>
      product.saleUnit === "weight"
        ? `${product.productName} ${lineFigure(product)}`
        : `${product.productName} ×${String(product.quantity)}`,
    )
    .join(" · ");
}

/** Ordre des codes, indépendant de la langue de l'hôte. */
function compareText(left: string, right: string): number {
  return left === right ? 0 : left < right ? -1 : 1;
}
