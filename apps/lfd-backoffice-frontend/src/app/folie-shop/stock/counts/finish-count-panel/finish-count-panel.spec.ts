import { TestBed } from '@angular/core/testing';
import type { FolieShopStockCountView } from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { httpRefusal } from '../../transfers/__tests__/http-refusal';
import { FINISHABLE } from '../__tests__/count-fixture';
import { StockCountsService } from '../data/stock-counts.service';
import { FinishCountPanel } from './finish-count-panel';

const ALL_COUNTED: FolieShopStockCountView = {
  ...FINISHABLE,
  lines: FINISHABLE.lines.filter(({ counted }) => counted !== null),
};

async function render(count: FolieShopStockCountView, fresh = count) {
  const one = vi.fn(async () => fresh);
  const finish = vi.fn(async (_id: string, _absent: boolean): Promise<void> => undefined);
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: StockCountsService, useValue: { one, finish } },
      { provide: FoldPanelRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(FinishCountPanel);
  fixture.componentRef.setInput('data', { count });
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, panel: fixture.componentInstance, root, finish, close };
}

describe('FinishCountPanel', () => {
  it('rappelle les ventes, montre les écarts, puis finit', async () => {
    const { panel, root, finish, close } = await render(ALL_COUNTED);
    expect(root.querySelector('[data-reminder]')).not.toBeNull();
    expect(root.textContent).toContain('FS-C');
    expect(root.textContent).not.toContain('FS-A');
    expect(root.querySelector('fold-checkbox')).toBeNull();
    await panel.submit();
    expect(finish).toHaveBeenCalledWith('cnt_1', false);
    expect(close).toHaveBeenCalledWith(true);
  });

  it('des lignes pas comptées demandent de dire que le reste est absent', async () => {
    const { panel, root, finish } = await render(FINISHABLE);
    expect(root.querySelector('[data-uncounted]')?.textContent).toContain('4 pièces attendues');
    await panel.submit();
    expect(finish).not.toHaveBeenCalled();
    panel.missingIsAbsent.set(true);
    await panel.submit();
    expect(finish).toHaveBeenCalledWith('cnt_1', true);
  });

  it('compté ailleurs entre-temps : il se relit, et « absent » se redit', async () => {
    const [first, ...rest] = FINISHABLE.lines;
    const fresh = {
      ...FINISHABLE,
      lines: first === undefined ? rest : [{ ...first, counted: 1, gap: -3 }, ...rest],
    };
    const { fixture, panel, root, finish } = await render(FINISHABLE, fresh);
    panel.missingIsAbsent.set(true);
    await panel.submit();
    await fixture.whenStable();
    expect(finish).not.toHaveBeenCalled();
    expect(panel.missingIsAbsent()).toBe(false);
    expect(root.querySelector('[data-changed]')).not.toBeNull();
  });

  it('un refus du serveur se lit avec ses mots', async () => {
    const { fixture, panel, root, finish, close } = await render(ALL_COUNTED);
    finish.mockRejectedValueOnce(httpRefusal('Il ne reste plus assez de pièces.'));
    await panel.submit();
    await fixture.whenStable();
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('plus assez de pièces');
    expect(close).not.toHaveBeenCalled();
  });
});
