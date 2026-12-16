import { TestBed } from '@angular/core/testing';
import type { FolieShopTransferScanPhase, FolieShopTransferView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { deskDouble, PICKING_LIST, PREPARED, SHIPPED } from '../__tests__/transfer-fixture';
import { TransfersService } from '../data/transfers.service';
import { TransferExceptionsCard } from './transfer-exceptions-card';

async function render(transfer: FolieShopTransferView, phase: FolieShopTransferScanPhase) {
  const { desk, provider } = deskDouble(transfer);
  const api = {
    setPicks: vi.fn(async () => undefined),
    setCount: vi.fn(async () => undefined),
    dismissScan: vi.fn(async () => undefined),
  };
  TestBed.configureTestingModule({
    providers: [
      provider,
      { provide: TransfersService, useValue: api },
      { provide: NotifyService, useValue: { success: vi.fn(), refused: vi.fn() } },
    ],
  });
  const fixture = TestBed.createComponent(TransferExceptionsCard);
  fixture.componentRef.setInput('transfer', transfer);
  fixture.componentRef.setInput('phase', phase);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, card: fixture.componentInstance, root, desk, api };
}

const STRAY = { sku: 'FS-X-L', picked: 2, counted: 1, article: null };

describe('TransferExceptionsCard', () => {
  it('au prélèvement, met l’article à zéro à chacune de ses adresses', async () => {
    const { card, desk, api } = await render({ ...PREPARED, unexpected: [STRAY] }, 'picking');
    const stop = {
      binId: 'bin_a',
      binCode: 'A-03-2',
      sku: 'FS-X-L',
      picked: 1,
      toPick: 0,
      article: null,
    };
    desk.pickingList.set({
      ...PICKING_LIST,
      stops: [...PICKING_LIST.stops, stop, { ...stop, binId: 'bin_g' }],
    });
    await card.settle({ key: 'k', what: '', why: '', target: { sku: 'FS-X-L' } });
    expect(api.setPicks).toHaveBeenCalledWith('trf_1', [
      { binId: 'bin_a', sku: 'FS-X-L', quantity: 0 },
      { binId: 'bin_g', sku: 'FS-X-L', quantity: 0 },
    ]);
    expect(desk.refresh).toHaveBeenCalled();
  });

  it('à l’arrivée, met le compté à zéro et écarte un code, sans montrer ceux du départ', async () => {
    const setAside = [
      { phase: 'picking' as const, scanId: 's1', code: '111', binId: 'bin_a' },
      { phase: 'arrival' as const, scanId: 's2', code: '222', binId: null },
    ];
    const { card, root, api } = await render(
      { ...SHIPPED, unexpected: [STRAY], setAside },
      'arrival',
    );
    expect(root.textContent).toContain('222');
    expect(root.textContent).not.toContain('111');
    await card.settle({ key: 'k', what: '', why: '', target: { sku: 'FS-X-L' } });
    expect(api.setCount).toHaveBeenCalledWith('trf_1', 'FS-X-L', 0);
    await card.settle({ key: 'k', what: '', why: '', target: { scanId: 's2' } });
    expect(api.dismissScan).toHaveBeenCalledWith('trf_1', 'arrival', 's2');
  });

  it('mettre à zéro attend que les lectures du poste soient parties', async () => {
    const { fixture, root, desk } = await render({ ...SHIPPED, unexpected: [STRAY] }, 'arrival');
    desk.holdsBack.set('1 lecture attend.');
    await fixture.whenStable();
    expect(root.querySelector<HTMLButtonElement>('[data-clear]')?.disabled).toBe(true);
  });
});
