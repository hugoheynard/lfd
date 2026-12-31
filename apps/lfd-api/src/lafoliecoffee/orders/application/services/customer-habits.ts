import type { CustomerSkuStat } from "@lfd/contracts";

import type { CatalogViewer } from "../../../catalog/domain/catalog-viewer.js";
import { unorderableCause, type UnorderableCause } from "../../../catalog/domain/orderable.js";
import type { ProductCatalogReader } from "../../../catalog/domain/ports/product-catalog.reader.js";
import type { SaleReferenceSuccessionReader } from "../../../catalog/domain/ports/sale-reference-succession.reader.js";
import type { CustomerSkuTally } from "../../domain/ports/customer-sku.reader.js";
import { regroupByLineage } from "../../domain/services/customer-sku-lineage.js";

/** La raison servie, par cause (`isOrderable`). */
const LOCKED_REASONS: Readonly<
  Record<UnorderableCause, NonNullable<CustomerSkuStat["lockedReason"]>>
> = {
  reserved_elsewhere: "reserved_to_other_account",
  off_menu: "off_menu",
};

/**
 * Les habitudes d'achat d'un client, **rejointes au catalogue** que lit `viewer`.
 *
 * Le nom et le prix
 * viennent du **catalogue d'aujourd'hui**, pas du snapshot de la commande. Un
 * commercial qui lit cette liste au téléphone annonce donc le tarif que le
 * serveur appliquera — et non celui d'il y a huit mois.
 *
 * Une déclinaison détachée ne fait qu'une ligne, sous sa référence la plus
 * récente (L7d-bis de `les-declinaisons.md`) : le client a pris
 * le même article, sous deux références.
 *
 * Le SKU disparu du catalogue n'est pas filtré : il descend avec son dernier nom
 * facturé et `stillAvailable: false`. Le retirer laisserait croire que le client
 * ne l'a jamais pris, et le commercial le proposerait à nouveau.
 */
export async function customerHabitsOf(
  ports: {
    readonly catalog: Pick<ProductCatalogReader, "resolveMany">;
    readonly lineage: Pick<SaleReferenceSuccessionReader, "latestOf">;
  },
  counted: readonly CustomerSkuTally[],
  viewer: CatalogViewer,
): Promise<readonly CustomerSkuStat[]> {
  const tallies = regroupByLineage(
    counted,
    await ports.lineage.latestOf(counted.map((tally) => tally.sku)),
  );
  // Résolus en un lot : un par un serait une requête par ligne.
  const items = await ports.catalog.resolveMany(
    tallies.map((tally) => tally.sku),
    viewer,
  );
  return tallies.map((tally) => {
    const item = items.get(tally.sku) ?? null;
    // Réservé ailleurs ou hors de la carte du site : listé, non commandable.
    const cause = item === null ? null : unorderableCause(item);
    return {
      sku: tally.sku,
      productName: item?.name ?? tally.lastProductName,
      unitPriceMillicents: item?.unitPriceMillicents ?? 0,
      orderCount: tally.orderCount,
      totalQuantity: tally.totalQuantity,
      totalCents: tally.totalCents,
      lastOrderedAt: tally.lastOrderedAt.toISOString(),
      stillAvailable: item !== null && cause === null,
      ...(cause === null ? {} : { lockedReason: LOCKED_REASONS[cause] }),
    };
  });
}
