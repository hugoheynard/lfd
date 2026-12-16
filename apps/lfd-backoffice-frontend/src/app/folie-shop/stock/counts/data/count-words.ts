import type {
  FolieShopStockCountScope,
  FolieShopStockCountStatus,
  FolieShopStockLocationKind,
} from '@lfd/backoffice-contracts';

import { signedPieces } from '../../../data/signed-label';

export const COUNT_STATUS_LABELS: Readonly<Record<FolieShopStockCountStatus, string>> = {
  counting: 'En cours',
  pending_approval: 'À approuver',
  validated: 'Validé',
  cancelled: 'Abandonné',
};

/** Ce qu'un inventaire couvre, en un mot de tableau. */
export const COUNT_SCOPE_LABELS: Readonly<Record<FolieShopStockCountScope['kind'], string>> = {
  all: 'Tout l’emplacement',
  items: 'Des articles',
  bins: 'Des adresses',
};

/** L'en-ligne se compte avec son entrepôt, et personne ne compte le transit (§ 5.8). */
export const COUNTED_KINDS: readonly FolieShopStockLocationKind[] = [
  'warehouse',
  'shop',
  'quarantine',
];

/** « Aucun », « − 3 », « + 1 ». */
export function gapLabel(gap: number | null): string {
  if (gap === null) {
    return '—';
  }
  return gap === 0 ? 'Aucun' : signedPieces(gap);
}
