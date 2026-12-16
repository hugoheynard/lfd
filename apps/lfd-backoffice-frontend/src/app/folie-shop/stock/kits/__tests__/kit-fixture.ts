import type {
  FolieShopArticleLabelView,
  FolieShopKitOrderView,
  FolieShopKitRecipeView,
  FolieShopStockWithBinsView,
} from '@lfd/backoffice-contracts';

import { WAREHOUSE } from '../../__tests__/stock-fixture';

export function named(fr: string): FolieShopArticleLabelView {
  return { productId: `prd_${fr}`, productName: { fr }, sizeCode: null, colourName: null };
}

/** Un coffret : deux mugs et un bonnet. */
export const RECIPE: FolieShopKitRecipeView = {
  id: 'kit_1',
  kitSku: 'FS-BOX',
  mode: 'assembled',
  status: 'active',
  components: [
    { sku: 'FS-MUG', quantity: 2, article: named('Mug') },
    { sku: 'FS-CAP', quantity: 1, article: named('Bonnet') },
  ],
  declaredAt: '2020-03-01T09:00:00.000Z',
  archivedAt: null,
  article: named('Coffret'),
};

export const ARCHIVED: FolieShopKitRecipeView = {
  ...RECIPE,
  id: 'kit_0',
  status: 'archived',
  components: [{ sku: 'FS-MUG', quantity: 1, article: named('Mug') }],
  archivedAt: '2020-02-01T09:00:00.000Z',
};

export const VIRTUAL: FolieShopKitRecipeView = {
  ...RECIPE,
  id: 'kit_v',
  kitSku: 'FS-DUO',
  mode: 'virtual',
  article: named('Duo'),
};

export const ORDER: FolieShopKitOrderView = {
  id: 'kor_1',
  reference: 'KIT-2020-0001',
  operation: 'assemble',
  recipeId: 'kit_1',
  kitSku: 'FS-BOX',
  quantity: 3,
  location: { id: 'loc_w', name: 'Entrepôt de Lyon' },
  binId: 'bin_a',
  binCode: 'A-03-2',
  lines: [
    { sku: 'FS-MUG', quantity: 6, article: named('Mug') },
    { sku: 'FS-CAP', quantity: 3, article: named('Bonnet') },
  ],
  performedBy: 'u1',
  performedAt: '2020-03-02T09:00:00.000Z',
  article: named('Coffret'),
};

/** Des pièces à l'entrepôt de Lyon, par adresse ; `promised` ne se prend pas. */
export function heldAt(
  sku: string,
  bins: Readonly<Record<string, number>>,
  promised = 0,
): FolieShopStockWithBinsView {
  const onHand = Object.values(bins).reduce((sum, pieces) => sum + pieces, 0);
  return {
    sku,
    locationId: WAREHOUSE.id,
    locationName: WAREHOUSE.name,
    locationKind: 'warehouse',
    onHand,
    reserved: promised,
    available: onHand - promised,
    computed: false,
    bins: Object.entries(bins).map(([binId, quantity]) => ({
      binId,
      binCode: WAREHOUSE.bins.find(({ id }) => id === binId)?.code ?? binId,
      quantity,
    })),
    article: named(sku),
  };
}
