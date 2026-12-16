import { TestBed } from '@angular/core/testing';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../__tests__/settled';
import { AT_ONLINE, AT_WAREHOUSE, LOCATIONS } from '../../__tests__/stock-fixture';
import { StockArticlesService } from '../../data/stock-articles.service';
import { StockLevelsService } from '../../data/stock-levels.service';
import { httpRefusal } from '../../transfers/__tests__/http-refusal';
import { StockCountsService } from '../data/stock-counts.service';
import { OpenCountPanel } from './open-count-panel';

async function render() {
  const open = vi.fn(async (_payload: unknown, _key: string) => ({ id: 'cnt_1' }));
  const at = vi.fn(async (id: string) => (id === 'loc_o' ? [AT_ONLINE] : [AT_WAREHOUSE]));
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: StockCountsService, useValue: { open } },
      { provide: StockLevelsService, useValue: { at } },
      { provide: StockArticlesService, useValue: { byCode: vi.fn() } },
      { provide: FoldPanelRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(OpenCountPanel);
  fixture.componentRef.setInput('data', { locations: LOCATIONS });
  await settled(fixture);
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, panel: fixture.componentInstance, root, open, at, close };
}

describe('OpenCountPanel', () => {
  it('rappelle les ventes et les pertes, puis ouvre sur tout l’emplacement', async () => {
    const { panel, root, open, close } = await render();
    expect(root.querySelector('[data-reminder]')).not.toBeNull();
    expect(panel.canSubmit()).toBe(false);
    panel.chooseLocation('loc_w');
    await panel.submit();
    expect(open.mock.calls[0]?.[0]).toEqual({ locationId: 'loc_w', scope: { kind: 'all' } });
    expect(close).toHaveBeenCalledWith('cnt_1');
  });

  it('une liste vide ne part pas ; les articles de l’en-ligne hébergé se proposent aussi', async () => {
    const { fixture, panel, open, at } = await render();
    panel.chooseLocation('loc_w');
    panel.chooseKind('items');
    await settled(fixture);
    expect(at.mock.calls.map(([id]) => id)).toEqual(['loc_w', 'loc_o']);
    expect(panel.canSubmit()).toBe(false);
    panel.skus.set(['FS-Z']);
    await panel.submit();
    expect(open.mock.calls[0]?.[0]).toMatchObject({ scope: { kind: 'items', skus: ['FS-Z'] } });
  });

  it('changer d’emplacement oublie ses adresses', async () => {
    const { panel } = await render();
    panel.chooseLocation('loc_w');
    panel.chooseKind('bins');
    panel.binIds.set(['bin_a']);
    expect(panel.canSubmit()).toBe(true);
    panel.chooseLocation('loc_q');
    expect(panel.canSubmit()).toBe(false);
  });

  it('un refus reste sous les yeux, et un réessai garde sa clé', async () => {
    const { fixture, panel, root, open, close } = await render();
    open.mockRejectedValueOnce(httpRefusal('Cet emplacement est archivé.'));
    panel.chooseLocation('loc_w');
    await panel.submit();
    await settled(fixture);
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('est archivé');
    expect(close).not.toHaveBeenCalled();
    await panel.submit();
    expect(open.mock.calls[1]?.[1]).toBe(open.mock.calls[0]?.[1]);
  });
});
