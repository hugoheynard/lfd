import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FolieShopPurchaseOrderView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { settled } from '../../../stock/__tests__/settled';
import { DRAFT, ORDER } from '../../__tests__/purchasing-fixture';
import { PurchaseOrdersService } from '../../data/purchase-orders.service';
import { SEASON_ROW } from '../__tests__/planning-fixture';
import { SeasonsService } from '../data/seasons.service';
import { OrderSeasonCard } from './order-season-card';

async function render(order: FolieShopPurchaseOrderView, canWrite = true) {
  const changeSeason = vi.fn(async () => undefined);
  const list = vi.fn(async () => [SEASON_ROW]);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: PurchaseOrdersService, useValue: { changeSeason } },
      { provide: SeasonsService, useValue: { list } },
      { provide: NotifyService, useValue: { success: vi.fn(), refused: vi.fn() } },
    ],
  });
  const fixture = TestBed.createComponent(OrderSeasonCard);
  fixture.componentRef.setInput('order', order);
  fixture.componentRef.setInput('canWrite', canWrite);
  const changed = vi.fn();
  fixture.componentInstance.changed.subscribe(changed);
  await settled(fixture);
  const root = fixture.nativeElement as HTMLElement;
  return { card: fixture.componentInstance, root, changeSeason, list, changed };
}

describe('OrderSeasonCard', () => {
  it('rattache un brouillon, ou l’en détache', async () => {
    const { card, changeSeason, changed } = await render(DRAFT);
    expect(card.canSave()).toBe(false);
    card.seasonId.set('sea_1');
    await card.save();
    expect(changeSeason).toHaveBeenCalledWith('po_1', 'sea_1');
    expect(changed).toHaveBeenCalledOnce();
    TestBed.resetTestingModule();
    const attached = await render({ ...DRAFT, seasonId: 'sea_1', seasonCode: 'PE27' });
    attached.card.seasonId.set(null);
    await attached.card.save();
    expect(attached.changeSeason).toHaveBeenCalledWith('po_1', null);
  });

  it('passée, se lit sans geste ni appel', async () => {
    const { root, list } = await render({ ...ORDER, seasonId: 'sea_1', seasonCode: 'PE27' });
    expect(root.querySelector('a')?.textContent).toContain('PE27');
    expect(root.querySelector('form')).toBeNull();
    expect(list).not.toHaveBeenCalled();
  });
});
