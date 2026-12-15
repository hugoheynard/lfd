import type {
  FolieShopItemToShipView,
  FolieShopPurchaseOrderStatus,
  FolieShopPurchaseOrderView,
  FolieShopSkuPieces,
} from '@lfd/backoffice-contracts';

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

/** « FS-K7-S × 1, FS-K7-M × 2 ». */
export function contentLabel(lines: readonly FolieShopSkuPieces[]): string {
  return lines.map(({ sku, pieces }) => `${sku} × ${String(pieces)}`).join(', ');
}

/**
 * Les pièces déjà en conteneur de chaque article d'une commande **passée** :
 * le commandé moins le reste à expédier. `toShip` ne porte que ce qui reste :
 * un article absent est entièrement parti. Pour une commande soldée ou
 * annulée, l'API ne dit pas le reste, et ce calcul serait faux.
 */
export function shippedByItem(
  order: FolieShopPurchaseOrderView,
  toShip: readonly FolieShopItemToShipView[],
): ReadonlyMap<string, number> {
  const remaining = new Map(toShip.map((item) => [item.orderItemId, item.remaining]));
  return new Map(
    order.lines
      .flatMap((line) => line.items)
      .map(({ id, pieces }) => [id, pieces - (remaining.get(id) ?? 0)]),
  );
}
