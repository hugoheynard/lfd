import { TestBed } from '@angular/core/testing';
import type { FolieShopStockCountView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { panelsDouble } from '../../receiving/__tests__/receipt-fixture';
import { COUNT, countDeskDouble, FINISHABLE } from '../__tests__/count-fixture';
import { StockCountsService } from '../data/stock-counts.service';
import { CountFinishCard } from './count-finish-card';

async function render(count: FolieShopStockCountView, panelResult?: true) {
  const { desk, provider } = countDeskDouble(count);
  const panels = panelsDouble(panelResult);
  const cancel = vi.fn(async () => undefined);
  const success = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provider,
      panels.provider,
      { provide: StockCountsService, useValue: { cancel } },
      { provide: NotifyService, useValue: { success, refused: vi.fn() } },
    ],
  });
  const fixture = TestBed.createComponent(CountFinishCard);
  fixture.componentRef.setInput('count', count);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return {
    fixture,
    card: fixture.componentInstance,
    root,
    desk,
    cancel,
    success,
    open: panels.open,
  };
}

describe('CountFinishCard', () => {
  it('dit ce qui retient la fin, et ce qui n’est pas compté', async () => {
    const { card, root, open } = await render(COUNT);
    expect(root.querySelector('[data-blockers]')?.textContent).toContain('FS-D (A-03-2)');
    expect(root.querySelector('[data-uncounted]')?.textContent).toContain('1 ligne');
    await card.finish();
    expect(open).not.toHaveBeenCalled();
  });

  it('des lectures en attente retiennent la fin et l’abandon', async () => {
    const { fixture, card, root, desk, open, cancel } = await render(FINISHABLE);
    desk.holdsBack.set('2 lectures de Bob attendent.');
    await fixture.whenStable();
    expect(root.querySelector('fold-danger-zone')).toBeNull();
    expect(root.querySelector('[data-cancel-held]')?.textContent).toContain('Bob');
    await card.finish();
    await card.cancel();
    expect(open).not.toHaveBeenCalled();
    expect(cancel).not.toHaveBeenCalled();
  });

  it('un autre poste a mis un code de côté entre-temps : pas de récapitulatif', async () => {
    const { card, desk, open } = await render(FINISHABLE);
    desk.refresh.mockImplementationOnce(async () => {
      desk.count.set(COUNT);
      return undefined;
    });
    await card.finish();
    expect(open).not.toHaveBeenCalled();
  });

  it('terminé au-dessus du seuil, dit qu’une autre personne approuve', async () => {
    const { card, desk, success } = await render(FINISHABLE, true);
    desk.refresh
      .mockImplementationOnce(async () => undefined)
      .mockImplementationOnce(async () => {
        desk.count.set({ ...FINISHABLE, status: 'pending_approval' });
        return undefined;
      });
    await card.finish();
    expect(success).toHaveBeenCalledWith(expect.stringContaining('une autre personne'));
  });

  it('en attente d’approbation, il s’abandonne encore, mais ne se finit plus', async () => {
    const { card, root, cancel } = await render({ ...FINISHABLE, status: 'pending_approval' });
    expect(root.querySelector('[data-finish]')).toBeNull();
    await card.cancel();
    expect(cancel).toHaveBeenCalledWith('cnt_1');
  });
});
