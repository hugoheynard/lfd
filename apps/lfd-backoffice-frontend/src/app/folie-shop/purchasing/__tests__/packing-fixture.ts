import type {
  FolieShopPackingListReductionView,
  FolieShopPackingListRowView,
} from '@lfd/backoffice-contracts';

/** Une ligne rattachée, à changer par ce que la spec éprouve. */
export function packingRow(
  change: Partial<FolieShopPackingListRowView> = {},
): FolieShopPackingListRowView {
  return {
    line: 2,
    carton: 'C-1',
    code: 'FS-A-M',
    supplierReference: '',
    size: '',
    colour: '',
    outcome: 'matched',
    sku: 'FS-A-M',
    pieces: 30,
    problem: null,
    message: null,
    orders: [],
    ...change,
  };
}

/** Dix pièces d'une commande en cours, que la liste n'annonce plus. */
export function packingReduction(
  change: Partial<FolieShopPackingListReductionView> = {},
): FolieShopPackingListReductionView {
  return {
    orderItemId: 'item_1',
    orderReference: 'PO-1',
    orderClosed: false,
    sku: 'FS-A-M',
    before: 10,
    after: 0,
    ...change,
  };
}
