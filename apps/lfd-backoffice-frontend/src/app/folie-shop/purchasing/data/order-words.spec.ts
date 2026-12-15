import { describe, expect, it } from 'vitest';

import { ORDER } from '../__tests__/purchasing-fixture';
import { shippedByItem } from './order-words';

describe('shippedByItem', () => {
  it('déduit l’expédié du reste ; un article absent du reste est entièrement parti', () => {
    const shipped = shippedByItem(ORDER, [
      {
        orderItemId: 'item_s',
        orderId: 'po_1',
        orderReference: 'PO-TEST-0001',
        sku: 'FS-A-S',
        ordered: 40,
        remaining: 15,
      },
      {
        orderItemId: 'item_c',
        orderId: 'po_1',
        orderReference: 'PO-TEST-0001',
        sku: 'FS-CAP',
        ordered: 50,
        remaining: 50,
      },
    ]);
    expect([...shipped]).toEqual([
      ['item_s', 25],
      ['item_m', 80],
      ['item_c', 0],
    ]);
  });
});
