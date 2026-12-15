import type { FolieShopPackingListRowView } from '@lfd/backoffice-contracts';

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
