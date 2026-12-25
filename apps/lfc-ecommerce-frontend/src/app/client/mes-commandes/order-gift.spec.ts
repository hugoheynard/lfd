import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { CustomerOrderLineView, CustomerOrderView } from '@lfd/contracts';
import { describe, expect, it } from 'vitest';

import { FR } from '../copy/fr';
import { OrderCancellationGateway } from '../order-cancellation/order-cancellation.gateway';
import { OrderRevisionGateway } from '../order-revision/order-revision.gateway';
import { HistoryTable } from './history-table/history-table';
import { OrderDetail } from './order-detail/order-detail';
import { historyRowOf, type HistoryOrder } from './order-rows';
import { ticketOf } from './order-ticket';
import { ticketRowsOf } from './order-ticket-rows';
import { LIVE_PICKUP } from './order-view.fixture';

/** La mention « Offert » d'une commande relue (`plan-cadeaux-de-commande.md`). */

const CIDER_LINE: CustomerOrderLineView = {
  sku: 'CID-001',
  productName: 'Cidre',
  unitPriceMillicents: 0,
  vatRate: 20,
  quantity: 2,
  saleUnit: 'piece',
  lineTotalCents: 0,
  pricing: null,
  allergens: null,
  pickupDiscountEligible: false,
  gift: true,
};

const GIFTED: CustomerOrderView = {
  ...LIVE_PICKUP,
  lines: [...LIVE_PICKUP.lines, CIDER_LINE],
};

/** La même, composée en TTC : elle a un ticket. */
const TICKETED: CustomerOrderView = {
  ...GIFTED,
  lines: [
    ...LIVE_PICKUP.lines.map((line) => ({
      ...line,
      unitPriceTtcCents: 600,
      lineTotalTtcCents: 1_200,
    })),
    { ...CIDER_LINE, unitPriceTtcCents: 0, lineTotalTtcCents: 0 },
  ],
  ttcTerms: { discountCents: 0, voucherCents: 0, deliveryFeeCents: 0 },
  ttcByRate: [{ rate: 5.5, htCents: 1_137, vatCents: 63, ttcCents: 1_200 }],
};

/** Le même article payé ET offert : 2 croissants payés, 3 offerts, servis des deux façons. */
const SAME_ARTICLE: CustomerOrderView = {
  ...TICKETED,
  lines: [
    ...TICKETED.lines.filter((line) => line.gift !== true),
    { ...CIDER_LINE, sku: 'VIE-001', productName: 'Croissant', quantity: 3 },
  ],
  gifts: [
    {
      sku: 'VIE-001',
      productName: 'Croissant',
      quantity: 3,
      vatRate: 5.5,
      allergens: null,
      unitValueMillicents: 568_500,
      unitValueTtcCents: 600,
    },
  ],
};

/** La même, d'un serveur qui ne sert plus la ligne marquée. */
const APART_ONLY: CustomerOrderView = {
  ...SAME_ARTICLE,
  lines: SAME_ARTICLE.lines.filter((line) => line.gift !== true),
};

const rowOf = (order: CustomerOrderView): HistoryOrder =>
  historyRowOf(order, '', { ...FR.orders, pickup: 'Retrait', delivery: 'Coursier' });

function detail(row: HistoryOrder): HTMLElement {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [OrderDetail],
    providers: [
      provideRouter([]),
      {
        provide: OrderCancellationGateway,
        useValue: { cancellability: () => Promise.resolve(null) },
      },
      {
        provide: OrderRevisionGateway,
        useValue: {
          order: () => Promise.resolve(null),
          changeRequest: () => Promise.resolve(null),
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(OrderDetail);
  fixture.componentRef.setInput('order', row);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('une commande relue avec un cadeau', () => {
  it('compte les pièces commandées, et le cadeau à part', () => {
    const row = rowOf(GIFTED);
    expect(row.pieces).toBe(2);
    expect(row.gifts).toEqual([{ name: 'Cidre', quantity: 2 }]);
    expect('gifts' in rowOf(LIVE_PICKUP)).toBe(false);
  });

  it('la liste dit « 2 art. + 2 offerts »', () => {
    TestBed.configureTestingModule({ imports: [HistoryTable] });
    const fixture = TestBed.createComponent(HistoryTable);
    fixture.componentRef.setInput('orders', [rowOf(GIFTED)]);
    fixture.detectChanges();
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('.mode-pieces')?.textContent,
    ).toContain('2 art. + 2 offerts');
  });

  it('le ticket dit « Offert », jamais 0,00 €, et garde son total', () => {
    const ticket = ticketOf(TICKETED);
    const rows = ticket === null ? [] : ticketRowsOf(ticket, FR.orders);

    expect(rows).toContainEqual({ label: '2 × Cidre', value: 'Offert' });
    expect(rows.map((row) => `${row.label} ${row.value}`).join('\n')).not.toMatch(/\b0,00/u);
    expect(ticket?.articlesCents).toBe(1_200);
  });

  it('un TTC absent de la ligne offerte ne fait pas disparaître le ticket', () => {
    const lines = TICKETED.lines.map((line) =>
      line.gift === true ? { ...line, unitPriceTtcCents: null, lineTotalTtcCents: null } : line,
    );
    expect(ticketOf({ ...TICKETED, lines })).not.toBeNull();
  });

  it.each([
    ['avec la ligne marquée', SAME_ARTICLE],
    ['sans elle', APART_ONLY],
  ])(
    'le même article payé et offert, %s : deux lignes, le cadeau une seule fois',
    (_name, order) => {
      const row = rowOf(order);
      expect(row.pieces).toBe(2);
      expect(row.gifts).toEqual([{ name: 'Croissant', quantity: 3 }]);

      const ticket = ticketOf(order);
      const rows = ticket === null ? [] : ticketRowsOf(ticket, FR.orders);
      expect(rows.filter((one) => one.label.includes('Croissant'))).toEqual([
        expect.objectContaining({ label: expect.stringContaining('2 × Croissant') as string }),
        { label: '3 × Croissant', value: 'Offert' },
      ]);
      expect(ticket?.articlesCents).toBe(1_200);
    },
  );

  it('le détail le dit une fois : au ticket, ou dans les faits sans ticket', () => {
    const bare = detail(rowOf(GIFTED));
    expect(bare.querySelector('[data-gift]')?.textContent).toMatch(/Offert\s*2 × Cidre/u);

    const ticketed = detail(rowOf(TICKETED));
    expect(ticketed.querySelector('[data-gift]')).toBeNull();
    expect(ticketed.querySelector('[data-ticket]')?.textContent).toContain('2 × Cidre');
  });
});
