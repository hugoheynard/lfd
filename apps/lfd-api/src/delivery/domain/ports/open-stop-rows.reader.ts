import type { OpenStop } from "../../channels/commerce/open-stops.reader.js";

/** Un arrêt ouvert tel que les tables de la livraison le disent — sans l'état de la commande. */
export type OpenStopRow = Omit<OpenStop, "orderState">;

/**
 * Port de **lecture** des arrêts restés ouverts, sur les seules tables de la
 * livraison (l'arrêt, sa tournée, ce que le départ a figé). L'état de la
 * commande est demandé ensuite au commerce, pour la page seulement
 * (`ListingOpenStops`).
 *
 * Le critère de « Non remis » (`UndeliveredStopsReader`) : arrêt de commande
 * ni retiré ni clos, tournée PARTIE, et rentrée — ou d'un jour antérieur à
 * `today`. Compté et paginé par la base.
 */
export abstract class OpenStopRowsReader {
  abstract page(
    today: string,
    window: { readonly offset: number; readonly limit: number },
    search?: string | null,
  ): Promise<{ readonly rows: readonly OpenStopRow[]; readonly total: number }>;
}
