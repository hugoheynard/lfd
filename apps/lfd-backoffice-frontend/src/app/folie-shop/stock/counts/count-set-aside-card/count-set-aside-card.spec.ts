import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { COUNT, countDeskDouble } from '../__tests__/count-fixture';
import { StockCountsService } from '../data/stock-counts.service';
import { CountSetAsideCard } from './count-set-aside-card';

async function render(editable: boolean) {
  const { desk, provider } = countDeskDouble();
  const dismissScan = vi.fn(async () => undefined);
  TestBed.configureTestingModule({
    providers: [
      provider,
      { provide: StockCountsService, useValue: { dismissScan } },
      { provide: NotifyService, useValue: { success: vi.fn(), refused: vi.fn() } },
    ],
  });
  const fixture = TestBed.createComponent(CountSetAsideCard);
  fixture.componentRef.setInput('count', COUNT);
  fixture.componentRef.setInput('editable', editable);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { card: fixture.componentInstance, root, desk, dismissScan };
}

describe('CountSetAsideCard', () => {
  it('montre le code et son adresse, et l’écarte', async () => {
    const { card, root, desk, dismissScan } = await render(true);
    expect(root.textContent).toContain('999');
    expect(root.textContent).toContain('GENERAL');
    const [scan] = COUNT.setAside;
    if (scan !== undefined) {
      await card.dismiss(scan);
    }
    expect(dismissScan).toHaveBeenCalledWith('cnt_1', 's9');
    expect(desk.refresh).toHaveBeenCalled();
  });

  it('en lecture seule, aucun geste', async () => {
    const { root } = await render(false);
    expect(root.querySelector('[data-dismiss]')).toBeNull();
  });
});
