import {
  compareDossierSheets,
  type DossierPublicPickupLayout,
  type ProductionBatchSheet,
  type SortableDossierSheet,
} from '@lfd/backoffice-contracts';

/**
 * **Le tableau des retraits particuliers, à l'écran** — la même page que le
 * PDF du dossier (`day-dossier-pickup-table.ts` côté API) : une table par
 * point de retrait, une ligne par commande, et ce qu'il faut y préparer.
 *
 * Le classement est celui du papier, sur le même comparateur partagé
 * (`compareDossierSheets`, ordre `due_time_customer`) : point de retrait par
 * nom puis par identifiant, heure croissante sans heure en dernier, client,
 * référence. Le spec le fige.
 */

/** Un produit à préparer pour un point de retrait. */
export interface PickupTableProduct {
  readonly sku: string;
  readonly productName: string;
  /** Des pièces, ou des grammes au poids. */
  readonly quantity: number;
  readonly saleUnit?: 'weight';
}

/** Un point de retrait : ses lignes dans l'ordre, et son récapitulatif. */
export interface PickupTableSite {
  /** Clé stable de la section : le nom et le site. */
  readonly key: string;
  readonly label: string;
  readonly rows: readonly ProductionBatchSheet[];
  readonly products: readonly PickupTableProduct[];
}

/** Le nom d'un point de retrait sans nom figé — celui du papier. */
const UNNAMED_SITE = 'Point de retrait sans nom';

/** Une commande de particulier en retrait : celle que le tableau range. */
export function isPublicPickup(sheet: ProductionBatchSheet): boolean {
  return sheet.clientele === 'public' && sheet.fulfillment.method === 'pickup';
}

/**
 * Les fiches que l'onglet Bons montre : aux formats en tableau, le papier ne tire
 * pas de bon pour un retrait particulier, l'aperçu non plus.
 */
export function sheetsOfBons(
  sheets: readonly ProductionBatchSheet[],
  layout: DossierPublicPickupLayout,
): readonly ProductionBatchSheet[] {
  return layout !== 'sheets' ? sheets.filter((sheet) => !isPublicPickup(sheet)) : sheets;
}

/** Le nom du client en tête de ligne : celui qu'on écrit sur le sac. */
export function pickupCustomerName(sheet: ProductionBatchSheet): string {
  const { tradeName, legalName } = sheet.customer;
  return tradeName === '' ? legalName : tradeName;
}

/** Le nom du point, comme le papier : son nom figé, sinon sa rue, sinon son site. */
function siteLabelOf(sheet: ProductionBatchSheet): string {
  const named = sheet.fulfillment.pickupLabel ?? sheet.fulfillment.address?.ligne1 ?? '';
  return named === '' ? (sheet.pickupSiteId ?? UNNAMED_SITE) : named;
}

function sortKeyOf(sheet: ProductionBatchSheet): SortableDossierSheet {
  const window = sheet.fulfillment.window;
  return {
    reference: sheet.reference,
    name: pickupCustomerName(sheet),
    dueAt: window?.start ?? window?.end ?? null,
  };
}

/** Les retraits particuliers du lot, rangés par point de retrait. */
export function publicPickupTableOf(
  sheets: readonly ProductionBatchSheet[],
): readonly PickupTableSite[] {
  const sites = new Map<string, { label: string; siteId: string; rows: ProductionBatchSheet[] }>();
  for (const sheet of sheets.filter(isPublicPickup)) {
    const label = siteLabelOf(sheet);
    const siteId = sheet.pickupSiteId ?? '';
    const key = `${label}\u0000${siteId}`;
    const site = sites.get(key) ?? { label, siteId, rows: [] };
    site.rows.push(sheet);
    sites.set(key, site);
  }
  return [...sites.entries()]
    .sort(
      ([, left], [, right]) =>
        left.label.localeCompare(right.label, 'fr') || compareText(left.siteId, right.siteId),
    )
    .map(([key, site]) => ({
      key,
      label: site.label,
      rows: [...site.rows].sort((left, right) =>
        compareDossierSheets('due_time_customer', sortKeyOf(left), sortKeyOf(right)),
      ),
      products: productsOf(site.rows),
    }));
}

/** Ce qu'il faut préparer pour le point, un produit par SKU, rangé par nom. */
function productsOf(rows: readonly ProductionBatchSheet[]): readonly PickupTableProduct[] {
  const bySku = new Map<string, PickupTableProduct>();
  for (const line of rows.flatMap((row) => row.lines)) {
    const known = bySku.get(line.sku);
    bySku.set(line.sku, {
      sku: line.sku,
      productName: known?.productName ?? line.productName,
      quantity: (known?.quantity ?? 0) + line.quantity,
      ...(line.saleUnit === 'weight' ? { saleUnit: 'weight' as const } : {}),
    });
  }
  return [...bySku.values()].sort(
    (left, right) =>
      left.productName.localeCompare(right.productName, 'fr') || compareText(left.sku, right.sku),
  );
}

/** Ordre des codes, indépendant de la langue de l'hôte. */
function compareText(left: string, right: string): number {
  return left === right ? 0 : left < right ? -1 : 1;
}
