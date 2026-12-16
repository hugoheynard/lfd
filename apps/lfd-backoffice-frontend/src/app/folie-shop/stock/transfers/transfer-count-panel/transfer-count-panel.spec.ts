import { TestBed } from '@angular/core/testing';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { BINS } from '../__tests__/transfer-fixture';
import { TransfersService } from '../data/transfers.service';
import { TransferCountPanel, type TransferCountPanelData } from './transfer-count-panel';

async function render(data: Partial<TransferCountPanelData>) {
  const api = { setPicks: vi.fn(async () => undefined), setCount: vi.fn(async () => undefined) };
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: TransfersService, useValue: api },
      { provide: FoldPanelRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(TransferCountPanel);
  fixture.componentRef.setInput('data', {
    transferId: 'trf_1',
    phase: 'arrival',
    sku: 'FS-A-M',
    article: null,
    choices: [{ sku: 'FS-A-M', article: null }],
    bin: null,
    bins: BINS,
    counted: 2,
    ...data,
  });
  await fixture.whenStable();
  return { panel: fixture.componentInstance, api, close };
}

describe('TransferCountPanel', () => {
  it('à l’arrivée, pose le total compté, et rien tant que rien ne change', async () => {
    const { panel, api, close } = await render({});
    expect(panel.canSubmit()).toBe(false);
    panel.counted.set(0);
    await panel.submit();
    expect(api.setCount).toHaveBeenCalledWith('trf_1', 'FS-A-M', 0);
    expect(close).toHaveBeenCalledWith(true);
  });

  it('au prélèvement, l’article et l’adresse se choisissent', async () => {
    const { panel, api } = await render({ phase: 'picking', sku: null });
    panel.counted.set(3);
    panel.sku.set('FS-A-M');
    expect(panel.canSubmit()).toBe(false);
    panel.binId.set('bin_g');
    await panel.submit();
    expect(api.setPicks).toHaveBeenCalledWith('trf_1', [
      { binId: 'bin_g', sku: 'FS-A-M', quantity: 3 },
    ]);
  });

  it('un code-barres scanné dans la quantité ne part pas', async () => {
    const { panel } = await render({});
    panel.counted.set(3_760_123_456_789);
    expect(panel.canSubmit()).toBe(false);
  });
});
