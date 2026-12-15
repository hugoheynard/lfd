import { TestBed } from '@angular/core/testing';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { LOCATIONS } from '../../__tests__/stock-fixture';
import { ReceiptsService } from '../data/receipts.service';
import { OpenReceiptPanel } from './open-receipt-panel';

const SHIPMENT = {
  id: 'shp_1',
  reference: 'MSKU-1',
  warehouseId: 'loc_w',
  arrivedOn: '2020-03-01',
  pieces: 19,
};

async function render(open: (payload: unknown, key: string) => Promise<{ id: string }>) {
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: ReceiptsService, useValue: { open } },
      { provide: FoldPanelRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(OpenReceiptPanel);
  fixture.componentRef.setInput('data', { shipment: SHIPMENT, locations: LOCATIONS });
  await fixture.whenStable();
  return {
    fixture,
    panel: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    close,
  };
}

describe('OpenReceiptPanel', () => {
  it('ouvre à l’adresse choisie ; une autre adresse est une autre intention', async () => {
    const open = vi.fn(async (_payload: unknown, _key: string) => ({ id: 'rcp_1' }));
    const { panel, close } = await render(open);
    await panel.submit();
    panel.binId.set('bin_a');
    await panel.submit();
    expect(open.mock.calls.map(([payload]) => payload)).toEqual([
      { shipmentId: 'shp_1', binId: null },
      { shipmentId: 'shp_1', binId: 'bin_a' },
    ]);
    expect(open.mock.calls[0]?.[1]).not.toBe(open.mock.calls[1]?.[1]);
    expect(close).toHaveBeenCalledWith('rcp_1');
  });

  it('garde le refus du serveur sous les yeux', async () => {
    const { fixture, panel, root, close } = await render(() =>
      Promise.reject({ status: 409, error: { message: 'Il a déjà sa réception.' } }),
    );
    await panel.submit();
    await fixture.whenStable();
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('Il a déjà sa réception.');
    expect(close).not.toHaveBeenCalled();
  });
});
