import type {
  FolieShopTransferLossReason,
  FolieShopTransferStatus,
  FolieShopTransferSummaryView,
} from '@lfd/backoffice-contracts';
import type { FoldBadgeVariant } from 'fold-ng';

export const TRANSFER_STATUS_LABELS: Readonly<Record<FolieShopTransferStatus, string>> = {
  draft: 'Brouillon',
  prepared: 'Préparé',
  shipped: 'En route',
  received: 'Réceptionné',
  cancelled: 'Annulé',
};

export const TRANSFER_STATUS_TONES: Readonly<Record<FolieShopTransferStatus, FoldBadgeVariant>> = {
  draft: 'neutral',
  prepared: 'accent',
  shipped: 'info',
  received: 'success',
  cancelled: 'neutral',
};

export const LOSS_REASON_LABELS: Readonly<Record<FolieShopTransferLossReason, string>> = {
  lost_in_transit: 'Perdu en route',
};

/** « Entrepôt de Lyon → Boutique d'Annecy ». */
export function routeLabel({
  origin,
  destination,
}: Pick<FolieShopTransferSummaryView, 'origin' | 'destination'>): string {
  return `${origin.name} → ${destination.name}`;
}
