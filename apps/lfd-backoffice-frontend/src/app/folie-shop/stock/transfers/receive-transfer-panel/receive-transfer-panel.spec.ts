import { TestBed } from '@angular/core/testing';
import type { FolieShopTransferView } from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { BINS, SHIPPED } from '../__tests__/transfer-fixture';
import { TransfersService } from '../data/transfers.service';
import { ReceiveTransferPanel } from './receive-transfer-panel';

const NOTHING: FolieShopTransferView = {
  ...SHIPPED,
  lines: SHIPPED.lines.map((line) => ({ ...line, counted: 0 })),
};

async function render(transfer: FolieShopTransferView, fresh = transfer) {
  const api = { one: vi.fn(async () => fresh), receive: vi.fn(async () => undefined) };
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: TransfersService, useValue: api },
      { provide: FoldPanelRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(ReceiveTransferPanel);
  fixture.componentRef.setInput('data', { transfer, bins: BINS });
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, panel: fixture.componentInstance, root, api, close };
}

describe('ReceiveTransferPanel', () => {
  it('montre les pertes et leur motif, puis range à l’adresse choisie', async () => {
    const { panel, root, api, close } = await render(SHIPPED);
    expect(root.textContent).toContain('Perdu en route');
    expect(root.textContent).toContain('FS-A-M');
    expect(root.textContent).not.toContain('FS-B-S');
    panel.binId.set('bin_g');
    await panel.submit();
    expect(api.receive).toHaveBeenCalledWith('trf_1', { binId: 'bin_g', everythingLost: false });
    expect(close).toHaveBeenCalledWith(true);
  });

  it('rien de compté : la perte de tout se coche avant de partir', async () => {
    const { panel, api } = await render(NOTHING);
    await panel.submit();
    expect(api.receive).not.toHaveBeenCalled();
    panel.everythingLost.set(true);
    await panel.submit();
    expect(api.receive).toHaveBeenCalledWith('trf_1', { binId: null, everythingLost: true });
  });

  it('des pièces comptées entre-temps décochent la perte et se relisent', async () => {
    const { fixture, panel, root, api } = await render(NOTHING, SHIPPED);
    panel.everythingLost.set(true);
    await panel.submit();
    await fixture.whenStable();
    expect(api.receive).not.toHaveBeenCalled();
    expect(root.querySelector('[data-changed]')).not.toBeNull();
    expect(panel.everythingLost()).toBe(false);
  });
});
