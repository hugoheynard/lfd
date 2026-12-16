import { TestBed } from '@angular/core/testing';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { COUNT } from '../__tests__/count-fixture';
import { countRows } from '../data/count-rows';
import { StockCountsService } from '../data/stock-counts.service';
import { CountLinePanel, type CountLinePanelData } from './count-line-panel';

const BINS = [
  { id: 'bin_a', code: 'A-03-2' },
  { id: 'bin_g', code: 'GENERAL' },
];

async function render(data: Partial<CountLinePanelData>) {
  const setCounted = vi.fn(
    async (_id: string, _payload: { readonly entryId: string }): Promise<void> => undefined,
  );
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: StockCountsService, useValue: { setCounted } },
      { provide: FoldPanelRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(CountLinePanel);
  fixture.componentRef.setInput('data', {
    countId: 'cnt_1',
    line: null,
    skus: null,
    bins: BINS,
    ...data,
  });
  await fixture.whenStable();
  return { panel: fixture.componentInstance, setCounted, close };
}

describe('CountLinePanel', () => {
  it('pose le total d’une ligne, zéro compris', async () => {
    const line = countRows(COUNT, []).find(({ sku }) => sku === 'FS-B') ?? null;
    const { panel, setCounted, close } = await render({ line });
    expect(panel.canSubmit()).toBe(false);
    panel.counted.set(0);
    await panel.submit();
    expect(setCounted).toHaveBeenCalledWith('cnt_1', {
      entryId: expect.any(String),
      binId: 'bin_g',
      sku: 'FS-B',
      counted: 0,
    });
    expect(close).toHaveBeenCalledWith(true);
  });

  it('un autre article se désigne par sa référence et son adresse, pas par un code-barres', async () => {
    const { panel, setCounted } = await render({});
    panel.counted.set(2);
    panel.binId.set('bin_a');
    panel.sku.set('3760123456789');
    expect(panel.canSubmit()).toBe(false);
    panel.sku.set('fs-z');
    await panel.submit();
    expect(setCounted.mock.calls[0]?.[1]).toMatchObject({ sku: 'FS-Z', binId: 'bin_a' });
  });

  it('un renvoi garde son identifiant ; un autre compté en est un autre', async () => {
    const { panel, setCounted } = await render({});
    setCounted.mockRejectedValue(new Error('réseau'));
    panel.sku.set('FS-Z');
    panel.binId.set('bin_a');
    panel.counted.set(2);
    await panel.submit();
    await panel.submit();
    panel.counted.set(3);
    await panel.submit();
    const ids = setCounted.mock.calls.map(([, { entryId }]) => entryId);
    expect(ids[1]).toBe(ids[0]);
    expect(ids[2]).not.toBe(ids[0]);
  });
});
