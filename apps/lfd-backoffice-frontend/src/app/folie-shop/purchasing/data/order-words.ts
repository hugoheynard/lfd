import type {
  FolieShopArticleLabelView,
  FolieShopPurchaseOrderStatus,
  FolieShopSkuPieces,
} from '@lfd/backoffice-contracts';

import { namedSku } from '../../stock/data/article-name';

export const ORDER_STATUS_LABELS: Readonly<Record<FolieShopPurchaseOrderStatus, string>> = {
  draft: 'Brouillon',
  placed: 'Passée',
  closed: 'Soldée',
  cancelled: 'Annulée',
};

/** « 12 pièces », « 1 pièce ». */
export function piecesLabel(pieces: number): string {
  return `${String(pieces)} ${pieces > 1 ? 'pièces' : 'pièce'}`;
}

/** « FS-K7-S, T-shirt Folie, S × 1 ; FS-K7-M, T-shirt Folie, M × 2 ». Un carton fournisseur se lit sans nom. */
export function contentLabel(
  lines: readonly (FolieShopSkuPieces & {
    readonly article?: FolieShopArticleLabelView | null;
  })[],
): string {
  return lines
    .map(({ sku, article, pieces }) => `${namedSku(sku, article)} × ${String(pieces)}`)
    .join(' ; ');
}
