import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { CustomerOrderView } from '@lfd/contracts';
import { describe, expect, it } from 'vitest';

import { ClientOrderHistory } from '../client-order-history.service';
import { LIVE_PICKUP } from '../order-view.fixture';
import { RetraitQr } from './retrait-qr';

/** Le contenu de la commande sous le QR : ce que le client vient chercher, cadeau compris. */

const [CROISSANT] = LIVE_PICKUP.lines;

const GIFT = {
  sku: 'VIE-001',
  productName: 'Croissant',
  quantity: 3,
  vatRate: 5.5,
  allergens: null,
  unitValueMillicents: 56_850,
  unitValueTtcCents: 60,
};

async function contentOf(order: CustomerOrderView): Promise<readonly string[]> {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [RetraitQr],
    providers: [
      provideRouter([]),
      { provide: ClientOrderHistory, useValue: { byId: () => Promise.resolve(order) } },
    ],
  });
  const fixture = TestBed.createComponent(RetraitQr);
  fixture.componentRef.setInput('orderRef', order.id);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return [...(fixture.nativeElement as HTMLElement).querySelectorAll('.lines li')].map((line) =>
    (line.textContent ?? '').replace(/\s+/gu, ' ').trim(),
  );
}

describe('RetraitQr, le contenu de la commande', () => {
  it('sans cadeau : ses articles, tels quels', async () => {
    expect(await contentOf(LIVE_PICKUP)).toEqual(['2 × Croissant']);
  });

  it('le même article payé et offert : deux lignes, l’offerte une seule fois', async () => {
    const marked = {
      ...LIVE_PICKUP,
      lines: LIVE_PICKUP.lines.flatMap((line) => [
        line,
        { ...line, quantity: 3, unitPriceMillicents: 0, lineTotalCents: 0, gift: true as const },
      ]),
      gifts: [GIFT],
    };
    expect(CROISSANT?.sku).toBe(GIFT.sku);
    expect(await contentOf(marked)).toEqual(['2 × Croissant', '3 × Croissant · Offert']);
    expect(await contentOf({ ...LIVE_PICKUP, gifts: [GIFT] })).toEqual([
      '2 × Croissant',
      '3 × Croissant · Offert',
    ]);
  });
});
