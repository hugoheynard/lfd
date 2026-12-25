import type { OrderLineView } from '@lfd/contracts';
import type { AdminDeliveryNoteView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { handedOverNoteOf, withOfferedShares } from './handed-over-note';

/**
 * Ce que les dialogues du livré pré-remplissent : chaque article de la
 * commande une fois, ses lignes réunies, avec sa quantité sur le bon remis —
 * zéro s'il n'y est plus, la commandée faute de bon remis. Des dates
 * seulement affichées : aucune n'est comparée à l'horloge.
 */

const line = (over: Partial<OrderLineView> = {}): OrderLineView => ({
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
  ...over,
});

const note = (over: Partial<AdminDeliveryNoteView> = {}): AdminDeliveryNoteView => ({
  audience: 'staff',
  number: 'CMD-2026-0042-1',
  orderId: 'ord_1',
  orderReference: 'CMD-2026-0042',
  orderPlacedAt: '2026-11-10T08:30:00.000Z',
  requestedFor: '2026-11-12',
  receivedOn: '2026-11-12',
  customer: { tradeName: 'Café des Arts', legalName: 'SARL Café des Arts' },
  fulfillment: {
    method: 'pickup',
    address: null,
    pickupLabel: null,
    window: null,
    contact: null,
    signatureRequired: false,
  },
  note: '',
  issuedAt: '2026-11-12T07:00:00.000Z',
  variant: 'pro',
  customerPhone: null,
  lines: [
    {
      sku: 'VIE-001-1',
      productName: 'Croissant',
      quantity: 4,
      unitPriceMillicents: 125_000,
      vatRate: 5.5,
      lineTotalCents: 500,
      unitPriceTtcCents: null,
      lineTotalTtcCents: null,
    },
  ],
  money: null,
  status: 'handed_over',
  plannedAt: '2026-11-11T20:00:00.000Z',
  preparedAt: '2026-11-12T06:00:00.000Z',
  handedOverAt: '2026-11-12T07:00:00.000Z',
  voidedAt: null,
  reprintNeeded: false,
  versions: [{ version: 1, cause: 'born', recordedAt: '2026-11-11T20:00:00.000Z' }],
  originKept: true,
  ...over,
});

describe('handedOverNoteOf', () => {
  it('réunit les lignes d’un article, et lit sa quantité sur le bon remis', () => {
    const lines = [
      line({ quantity: 3 }),
      line({ quantity: 2 }),
      line({ sku: 'SAU-001-1', productName: 'Saumon', saleUnit: 'weight', quantity: 500 }),
    ];

    expect(handedOverNoteOf(lines, [note()])).toEqual({
      noteNumber: 'CMD-2026-0042-1',
      handedOverAt: '2026-11-12T07:00:00.000Z',
      articles: [
        {
          sku: 'VIE-001-1',
          productName: 'Croissant',
          saleUnit: 'piece',
          ordered: 5,
          handedOver: 4,
        },
        {
          sku: 'SAU-001-1',
          productName: 'Saumon',
          saleUnit: 'weight',
          ordered: 500,
          handedOver: 0,
        },
      ],
    });
  });

  it('ne lit que le bon remis, et pré-remplit la commandée faute de bon remis', () => {
    const prepared = note({ status: 'prepared', number: 'CMD-2026-0042-2' });

    expect(handedOverNoteOf([line()], [prepared])).toEqual({
      noteNumber: null,
      handedOverAt: null,
      articles: [
        {
          sku: 'VIE-001-1',
          productName: 'Croissant',
          saleUnit: 'piece',
          ordered: 5,
          handedOver: 5,
        },
      ],
    });
    expect(handedOverNoteOf([line()], [prepared, note()]).noteNumber).toBe('CMD-2026-0042-1');
  });

  it('un article payé et offert tient sur un article, qui dit sa part offerte', () => {
    const read = handedOverNoteOf(
      [line({ quantity: 2 }), line({ quantity: 3, gift: true })],
      [note()],
    );
    expect(read.articles).toEqual([
      {
        sku: 'VIE-001-1',
        productName: 'Croissant',
        saleUnit: 'piece',
        ordered: 5,
        handedOver: 4,
        orderedOffered: 3,
      },
    ]);

    const served = withOfferedShares(read, [
      {
        sku: 'VIE-001-1',
        productName: 'Croissant',
        saleUnit: 'piece',
        orderedQuantity: 5,
        orderedOfferedQuantity: 3,
        deliveredQuantity: 4,
        offeredQuantity: 2,
        unitPriceMillicents: 125_000,
      },
    ]);
    expect(served.articles[0]).toMatchObject({ orderedOffered: 3, handedOverOffered: 2 });
  });

  it('un article seulement offert ne dit pas de part', () => {
    const [article] = handedOverNoteOf([line({ gift: true })], [note()]).articles;
    expect(article).not.toHaveProperty('orderedOffered');
  });
});
