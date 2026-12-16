import type { FolieShopWriteOffReason, FolieShopWriteOffStatus } from '@lfd/backoffice-contracts';
import type { FoldBadgeVariant, FoldSelectOption } from 'fold-ng';

export const WRITE_OFF_REASON_LABELS: Readonly<Record<FolieShopWriteOffReason, string>> = {
  damaged: 'Abîmé',
  stolen: 'Volé',
  lost: 'Égaré',
  sample: 'Échantillon',
  other: 'Autre',
};

/** Dans l'ordre où on les rencontre ; « autre » en dernier. */
export const WRITE_OFF_REASON_OPTIONS: readonly FoldSelectOption<FolieShopWriteOffReason>[] = (
  ['damaged', 'stolen', 'lost', 'sample', 'other'] as const
).map((value) => ({ value, label: WRITE_OFF_REASON_LABELS[value] }));

export const WRITE_OFF_STATUS_LABELS: Readonly<Record<FolieShopWriteOffStatus, string>> = {
  pending_approval: 'À approuver',
  posted: 'Sortie du stock',
  rejected: 'Refusée',
};

export const WRITE_OFF_STATUS_TONES: Readonly<Record<FolieShopWriteOffStatus, FoldBadgeVariant>> = {
  pending_approval: 'warning',
  posted: 'success',
  rejected: 'neutral',
};
