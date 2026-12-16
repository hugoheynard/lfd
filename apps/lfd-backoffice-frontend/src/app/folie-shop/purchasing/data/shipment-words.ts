import type {
  FolieShopShipmentStatus,
  FolieShopShipmentSummaryView,
} from '@lfd/backoffice-contracts';

/** Le filtre de la liste : `open`, ce qui n'est pas encore au stock. */
export type ShipmentFilter = 'open' | FolieShopShipmentStatus;

export const SHIPMENT_STATUS_LABELS: Readonly<Record<FolieShopShipmentStatus, string>> = {
  planned: 'Prévu',
  in_transit: 'En route',
  arrived: 'Arrivé, à réceptionner',
  received: 'Réceptionné',
  cancelled: 'Annulé',
  lost: 'Perdu',
};

/** Encore en chemin : le contenu, la destination et l'arrivée prévue se corrigent. */
export function isOnTheWay(status: FolieShopShipmentStatus): boolean {
  return status === 'planned' || status === 'in_transit';
}

/** Pas encore au stock : la référence, le transporteur et les frais se corrigent. */
export function isNotReceived(status: FolieShopShipmentStatus): boolean {
  return isOnTheWay(status) || status === 'arrived';
}

/** Les retards d'abord ; pour le reste, l'ordre du serveur (la prochaine arrivée prévue). */
export function lateFirst(
  shipments: readonly FolieShopShipmentSummaryView[],
): readonly FolieShopShipmentSummaryView[] {
  return [...shipments.filter((row) => row.late), ...shipments.filter((row) => !row.late)];
}
