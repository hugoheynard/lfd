import { TestBed } from '@angular/core/testing';
import type { OrderLineView } from '@lfd/contracts';
import type { AdminDeliveryNoteView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { adminOrder } from '../../commandes/__tests__/admin-order-fixture';
import { DeliveryNotesService } from '../../commandes/delivery-notes.service';
import { AdminOrdersService } from '../../commandes/orders.service';
import { HandedOverNoteService } from '../handed-over-note.service';

/** La commande et ses bons se lisent pour la même commande, et se composent. */

const LINE: OrderLineView = {
  sku: 'VIE-001-1',
  productName: 'Croissant',
  unitPriceMillicents: 125_000,
  vatRate: 5.5,
  quantity: 5,
  saleUnit: 'piece',
  lineTotalCents: 625,
  unitPriceTtcCents: null,
  lineTotalTtcCents: null,
  pricing: null,
  allergens: null,
};
const NO_NOTE: readonly AdminDeliveryNoteView[] = [];
describe('HandedOverNoteService', () => {
  it('lit la commande et ses bons, et rend le bon remis article par article', async () => {
    const asked: string[] = [];
    TestBed.configureTestingModule({
      providers: [
        {
          provide: AdminOrdersService,
          useValue: {
            byId: (id: string) => {
              asked.push(`order:${id}`);
              return Promise.resolve(adminOrder({ lines: [LINE] }));
            },
          },
        },
        {
          provide: DeliveryNotesService,
          useValue: {
            ofOrder: (id: string) => {
              asked.push(`notes:${id}`);
              return Promise.resolve(NO_NOTE);
            },
          },
        },
      ],
    });

    const note = await TestBed.inject(HandedOverNoteService).read('ord_1');

    expect(asked).toEqual(['order:ord_1', 'notes:ord_1']);
    expect(note.noteNumber).toBeNull();
    expect(note.articles).toEqual([
      { sku: 'VIE-001-1', productName: 'Croissant', saleUnit: 'piece', ordered: 5, handedOver: 5 },
    ]);
  });
});
