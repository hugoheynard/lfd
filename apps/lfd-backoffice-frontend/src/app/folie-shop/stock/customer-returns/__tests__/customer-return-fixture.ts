import type { FolieShopCustomerReturnView } from '@lfd/backoffice-contracts';

import { TEE } from '../../value/__tests__/value-fixture';

/** Deux remises en vente, une abîmée, une qui manquait dans le colis. */
export const RETURN: FolieShopCustomerReturnView = {
  id: 'crt_1',
  reference: 'RC-2020-0001',
  orderLineRef: 'WEB-1001/1',
  warehouse: { id: 'loc_w', name: 'Entrepôt de Lyon' },
  receivedBy: 'u1',
  receivedAt: '2020-03-01T09:00:00.000Z',
  lines: [
    { sku: 'FS-A-M', verdict: 'damaged', quantity: 1, locationId: 'loc_q', article: TEE },
    { sku: 'FS-A-M', verdict: 'lost', quantity: 1, locationId: null, article: TEE },
    { sku: 'FS-A-M', verdict: 'restocked', quantity: 2, locationId: 'loc_o', article: TEE },
  ],
};
