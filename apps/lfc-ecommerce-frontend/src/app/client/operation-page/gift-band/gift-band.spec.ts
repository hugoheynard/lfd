import { TestBed } from '@angular/core/testing';
import type { ShopGiftsView } from '@lfd/shop-contracts';
import { afterEach, describe, expect, it } from 'vitest';

import { CIDER, provideGifts } from '../../shop/shop-gifts.fixture';
import { GiftBand } from './gift-band';

async function mount(offers: ShopGiftsView, skus = CIDER.skus): Promise<HTMLElement> {
  TestBed.configureTestingModule({
    imports: [GiftBand],
    providers: [provideGifts(offers).provider],
  });
  const fixture = TestBed.createComponent(GiftBand);
  fixture.componentRef.setInput('skus', skus);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

afterEach(() => {
  TestBed.resetTestingModule();
});

describe('GiftBand', () => {
  it('dit le seuil de l’offre, pas un nombre écrit d’avance', async () => {
    const root = await mount([{ ...CIDER, orderLimit: 300 }]);
    expect(root.textContent).toContain('La galette divise, le cidre réconcilie');
    expect(root.textContent).toContain(
      'Une bouteille offerte par galette, aux 300 premières commandes.',
    );
  });

  it('suit la règle « une par commande »', async () => {
    const root = await mount([{ ...CIDER, rule: 'per_order' }]);
    expect(root.textContent).toContain('Une bouteille offerte par commande');
  });

  it('se tait sans offre, ou pour d’autres articles', async () => {
    expect((await mount([])).querySelector('[data-test="operation-gift"]')).toBeNull();
    TestBed.resetTestingModule();
    const other = await mount([CIDER], ['AUTRE']);
    expect(other.querySelector('[data-test="operation-gift"]')).toBeNull();
  });
});
