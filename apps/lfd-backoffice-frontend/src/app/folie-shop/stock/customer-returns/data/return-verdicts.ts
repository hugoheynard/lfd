import type { FolieShopReturnVerdict } from '@lfd/backoffice-contracts';
import type { FoldBadgeVariant, FoldSelectOption } from 'fold-ng';

export const VERDICT_LABELS: Readonly<Record<FolieShopReturnVerdict, string>> = {
  restocked: 'Remise en vente',
  damaged: 'Abîmée',
  lost: 'Absente du colis',
};

export const VERDICT_TONES: Readonly<Record<FolieShopReturnVerdict, FoldBadgeVariant>> = {
  restocked: 'success',
  damaged: 'warning',
  lost: 'alert',
};

/** Le plus courant d'abord. */
export const VERDICT_OPTIONS: readonly FoldSelectOption<FolieShopReturnVerdict>[] = (
  ['restocked', 'damaged', 'lost'] as const
).map((value) => ({ value, label: VERDICT_LABELS[value] }));
