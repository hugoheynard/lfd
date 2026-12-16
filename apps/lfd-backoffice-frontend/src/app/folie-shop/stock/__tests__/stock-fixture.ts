import type {
  FolieShopStockLocationView,
  FolieShopStockWithBinsView,
} from '@lfd/backoffice-contracts';

export const WAREHOUSE: FolieShopStockLocationView = {
  id: 'loc_w',
  kind: 'warehouse',
  name: 'Entrepôt de Lyon',
  hostedInId: null,
  status: 'active',
  bins: [
    { id: 'bin_a', code: 'A-03-2', founding: false, status: 'active' },
    { id: 'bin_g', code: 'GENERAL', founding: true, status: 'active' },
    { id: 'bin_old', code: 'Z-99', founding: false, status: 'archived' },
  ],
};

export const ONLINE: FolieShopStockLocationView = {
  id: 'loc_o',
  kind: 'online',
  name: 'Site web',
  hostedInId: 'loc_w',
  status: 'active',
  bins: [],
};

export const QUARANTINE: FolieShopStockLocationView = {
  id: 'loc_q',
  kind: 'quarantine',
  name: 'Abîmés de Lyon',
  hostedInId: 'loc_w',
  status: 'active',
  bins: [{ id: 'bin_q', code: 'QUARANTAINE', founding: true, status: 'active' }],
};

export const LOCATIONS = [WAREHOUSE, ONLINE, QUARANTINE];

export const AT_WAREHOUSE: FolieShopStockWithBinsView = {
  sku: 'FS-K7M3QT-M-03',
  locationId: 'loc_w',
  locationName: 'Entrepôt de Lyon',
  locationKind: 'warehouse',
  onHand: 15,
  reserved: 4,
  available: 11,
  computed: false,
  bins: [
    { binId: 'bin_a', binCode: 'A-03-2', quantity: 12 },
    { binId: 'bin_g', binCode: 'GENERAL', quantity: 3 },
  ],
};

export const AT_ONLINE: FolieShopStockWithBinsView = {
  sku: 'FS-K7M3QT-M-03',
  locationId: 'loc_o',
  locationName: 'Site web',
  locationKind: 'online',
  onHand: 7,
  reserved: 0,
  available: 7,
  computed: false,
  bins: [{ binId: 'bin_a', binCode: 'A-03-2', quantity: 7 }],
};
