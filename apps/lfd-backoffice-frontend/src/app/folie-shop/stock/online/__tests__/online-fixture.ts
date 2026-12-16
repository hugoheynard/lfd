import type { FolieShopPreorderQuotaView, FolieShopWebSourceView } from '@lfd/backoffice-contracts';

import { TEE } from '../../value/__tests__/value-fixture';

/** Une boutique que personne n'a réglée : fermée au web. */
export const CLOSED_SHOP: FolieShopWebSourceView = {
  locationId: 'loc_s',
  locationName: 'Boutique d’Annecy',
  pickup: false,
  shipping: false,
  priority: 1,
  safetyStock: 2,
};

export const OPEN_SHOP: FolieShopWebSourceView = {
  locationId: 'loc_t',
  locationName: 'Boutique de Val',
  pickup: true,
  shipping: true,
  priority: 3,
  safetyStock: 5,
};

/** 50 à vendre d'avance, 12 promises à deux commandes, 80 en route. */
export const QUOTA: FolieShopPreorderQuotaView = {
  locationId: 'loc_o',
  locationName: 'Site web',
  warehouse: { id: 'loc_w', name: 'Entrepôt de Lyon' },
  sku: 'FS-A-M',
  cap: 50,
  reserved: 12,
  waiting: [
    { orderLineRef: 'WEB-1001/1', pieces: 10 },
    { orderLineRef: 'WEB-1002/1', pieces: 2 },
  ],
  incoming: 80,
  expectedOn: '2020-03-01',
  overpromised: false,
  article: TEE,
};
