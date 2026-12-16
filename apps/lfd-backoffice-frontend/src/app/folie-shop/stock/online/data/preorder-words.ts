import type {
  FolieShopIncomingStockView,
  FolieShopPreorderQuotaView,
} from '@lfd/backoffice-contracts';

import { dayLabel } from '../../../data/day-label';
import { piecesLabel } from '../../../purchasing/data/order-words';
import { sourceLabel } from '../../data/incoming-stock';

type Quota = FolieShopPreorderQuotaView;

/** Un contingent n'a pas d'identifiant : un article, à un emplacement en ligne. */
export function quotaKey({ locationId, sku }: Pick<Quota, 'locationId' | 'sku'>): string {
  return `${locationId}/${sku}`;
}

/** « 12 pièces déjà promises », « 1 pièce déjà promise ». */
export function promisedLabel(pieces: number): string {
  return `${piecesLabel(pieces)} déjà ${pieces > 1 ? 'promises' : 'promise'}`;
}

/** Ce qui se précommande encore. */
export function placesLeft({ cap, reserved }: Quota): number {
  return Math.max(cap - reserved, 0);
}

/** « 80, dès le 1er mars 2026 », ou qu'il n'arrive plus rien. */
export function arrivalLabel({ incoming, expectedOn }: Quota): string {
  return expectedOn === null ? 'Rien' : `${String(incoming)}, dès le ${dayLabel(expectedOn)}`;
}

/**
 * Ce qui dépasse, et le geste de sortie ; `null` : rien ne dépasse. Baisser
 * suffit tant que les pièces déjà promises arrivent ; sinon des clients
 * attendent des pièces qui ne viennent plus.
 */
export function overpromiseLabel(quota: Quota): string | null {
  const { overpromised, cap, reserved, incoming, warehouse } = quota;
  if (!overpromised) {
    return null;
  }
  const short = reserved - incoming;
  return short > 0
    ? `Il manque ${piecesLabel(short)} à « ${warehouse.name} » pour servir les clients qui attendent. Commandez-en au fournisseur, ou prévenez ces clients.`
    : `Ouvert pour ${piecesLabel(cap)}, alors qu’il n’en arrive que ${String(incoming)} à « ${warehouse.name} ». Baissez le nombre, ou commandez-en au fournisseur.`;
}

/** Ce que les achats font arriver à cet entrepôt : un transfert n'est pas une arrivée à vendre d'avance. */
export function boughtFor(
  incoming: readonly FolieShopIncomingStockView[],
  warehouseId: string,
): readonly FolieShopIncomingStockView[] {
  return incoming.filter(
    ({ locationId, source }) => locationId === warehouseId && source.kind !== 'transfer',
  );
}

/** « 80 pièces le 1er mars 2026 (Conteneur CT-1) ». */
export function arrivalLine({ pieces, expectedOn, source }: FolieShopIncomingStockView): string {
  return `${piecesLabel(pieces)} le ${dayLabel(expectedOn)} (${sourceLabel(source)})`;
}
