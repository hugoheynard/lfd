import type {
  FolieShopShopSalesView,
  FolieShopStockLocationView,
  FolieShopStockWithBinsView,
} from '@lfd/backoffice-contracts';

export const SHOP: FolieShopStockLocationView = {
  id: 'loc_s',
  kind: 'shop',
  name: 'Boutique d’Annecy',
  hostedInId: null,
  status: 'active',
  bins: [{ id: 'bin_s', code: 'GENERAL', founding: true, status: 'active' }],
};

export const AT_SHOP: FolieShopStockWithBinsView = {
  sku: 'FS-A',
  locationId: 'loc_s',
  locationName: SHOP.name,
  locationKind: 'shop',
  onHand: 2,
  reserved: 0,
  available: 2,
  computed: false,
  bins: [{ binId: 'bin_s', binCode: 'GENERAL', quantity: 2 }],
  article: { productId: 'p', productName: { fr: 'T-shirt' }, sizeCode: null, colourName: null },
};

/** Trois vendues, deux au stock. */
export const SALES: FolieShopShopSalesView = {
  id: 'sal_1',
  shop: { id: 'loc_s', name: SHOP.name },
  soldOn: '2020-03-01',
  supplement: false,
  recordedBy: 'u1',
  recordedAt: '2020-03-02T08:00:00.000Z',
  lines: [{ sku: 'FS-A', quantity: 3, posted: 2, missing: 1, article: null, components: [] }],
  releasedHolders: [],
};
