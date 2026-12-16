import { TestBed } from '@angular/core/testing';
import type { FolieShopProductSellThroughView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { settled } from '../../../stock/__tests__/settled';
import { SOLD } from '../__tests__/planning-fixture';
import { SeasonsService } from '../data/seasons.service';
import { SellThroughCard } from './sell-through-card';

async function render(products: readonly FolieShopProductSellThroughView[]) {
  const days = { receivedFrom: '2026-09-01', salesFrom: '2027-03-01', salesTo: '2027-08-31' };
  const sellThrough = async () => ({ seasonId: 'sea_1', code: 'PE27', ...days, products });
  TestBed.configureTestingModule({
    providers: [{ provide: SeasonsService, useValue: { sellThrough } }],
  });
  const fixture = TestBed.createComponent(SellThroughCard);
  fixture.componentRef.setInput('seasonId', 'sea_1');
  await settled(fixture);
  return fixture.nativeElement as HTMLElement;
}

describe('SellThroughCard', () => {
  it('dit la part vendue, et pourquoi une taille dépasse 100 %', async () => {
    const root = await render([SOLD]);
    expect(root.textContent).toContain('46,3');
    expect(root.querySelector('[data-beyond]')).not.toBeNull();
    expect(root.querySelector('[data-not-started]')).toBeNull();
  });

  it('avant la vente, dit quand elle commence et n’invente aucune part', async () => {
    const none = { sold: 0, received: 0, permille: null, weeks: [] };
    const root = await render([{ ...SOLD, ...none, sizes: [{ sizeCode: 'S', ...none }] }]);
    expect(root.querySelector('[data-not-started]')?.textContent).toContain('1er mars 2027');
    expect(root.textContent).toContain('Rien reçu');
  });
});
