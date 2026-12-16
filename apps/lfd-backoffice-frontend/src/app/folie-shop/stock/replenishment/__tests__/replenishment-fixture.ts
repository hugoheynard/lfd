import type {
  FolieShopReplenishmentLineView,
  FolieShopReplenishmentRouteView,
} from '@lfd/backoffice-contracts';

import { TEE } from '../../value/__tests__/value-fixture';

export const LINE: FolieShopReplenishmentLineView = {
  sku: 'FS-A-M',
  quantity: 7,
  minimum: 5,
  target: 10,
  available: 1,
  incoming: 2,
  drafted: 0,
  article: TEE,
};

export const TO_SHOP: FolieShopReplenishmentRouteView = {
  kind: 'transfer',
  origin: { id: 'loc_w', name: 'Entrepôt de Lyon' },
  destination: { id: 'loc_s', name: 'Boutique d’Annecy' },
  lines: [LINE],
};

export const TO_WEB: FolieShopReplenishmentRouteView = {
  kind: 'allocation',
  origin: { id: 'loc_w', name: 'Entrepôt de Lyon' },
  destination: { id: 'loc_o', name: 'Site web' },
  lines: [LINE],
};
