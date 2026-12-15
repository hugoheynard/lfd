import { TestBed } from '@angular/core/testing';
import type { FolieShopTransferView, StaffPermission } from '@lfd/backoffice-contracts';
import { NEVER, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { grantReceiving, STOCK_WRITE } from '../../receiving/__tests__/receipt-fixture';
import { DurableDouble, httpError } from '../../scan/__tests__/scan-doubles';
import { ScanSession, type ScanSessionOptions } from '../../scan/data/scan-session';
import { ScanSessions } from '../../scan/data/scan-sessions.service';
import { DRAFT, PICKING_LIST, PREPARED, SHIPPED } from '../__tests__/transfer-fixture';
import { TransferDesk, transferWaiting } from './transfer-desk';
import { TransfersService } from './transfers.service';

const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 5));

function boot(first: FolieShopTransferView, granted: readonly StaffPermission[] = STOCK_WRITE) {
  const store = new DurableDouble();
  const api = {
    one: vi.fn(async () => first),
    pickingList: vi.fn(async () => PICKING_LIST),
    sendPickScans: vi.fn((_id: string, _payload: unknown) => of(undefined)),
    sendArrivalScans: vi.fn((_id: string, _payload: unknown) => of(undefined)),
  };
  const open = vi.fn(async (options: ScanSessionOptions) => {
    const session = new ScanSession(store, options);
    await session.start();
    return session;
  });
  TestBed.configureTestingModule({
    providers: [
      TransferDesk,
      grantReceiving(granted),
      { provide: TransfersService, useValue: api },
      { provide: ScanSessions, useValue: { open } },
    ],
  });
  return { desk: TestBed.inject(TransferDesk), api, open, store };
}

describe('TransferDesk', () => {
  it('au prélèvement, envoie l’adresse de chaque pièce, puis relit la liste', async () => {
    const { desk, api } = boot(PREPARED);
    await desk.open('trf_1');
    await desk.scan('376', 'bin_a');
    await tick();
    expect(api.sendPickScans).toHaveBeenCalledWith('trf_1', {
      scans: [{ scanId: expect.any(String), code: '376', binId: 'bin_a' }],
    });
    expect(api.pickingList).toHaveBeenCalledTimes(2);
    expect(desk.holdsBack()).toBeNull();
  });

  it('à l’arrivée, envoie les codes seuls, et ne demande pas la liste de prélèvement', async () => {
    const { desk, api } = boot(SHIPPED);
    await desk.open('trf_1');
    await desk.scan('376', null);
    await tick();
    expect(api.sendArrivalScans).toHaveBeenCalledWith('trf_1', {
      scans: [{ scanId: expect.any(String), code: '376' }],
    });
    expect(api.sendPickScans).not.toHaveBeenCalled();
    expect(api.pickingList).not.toHaveBeenCalled();
  });

  it('une lecture qui attend retient l’expédition et l’annulation', async () => {
    const { desk, api } = boot(PREPARED);
    api.sendPickScans.mockReturnValue(NEVER);
    await desk.open('trf_1');
    await desk.scan('FS-A-M', 'bin_a');
    expect(desk.verdict()?.message).toContain('4 sur 5');
    expect(desk.holdsBack()).toContain('1 lecture');
    expect(desk.cancelHeld()).toContain('1 lecture');
  });

  it('une lecture refusée au brouillon repart une fois le transfert préparé à nouveau', async () => {
    const { desk, api, store } = boot(DRAFT);
    api.sendPickScans.mockReturnValueOnce(throwError(() => httpError(409, 'En brouillon.')));
    await store.add({
      scanId: 'x1',
      sessionId: 'transfer:trf_1:picking',
      userId: 'u1',
      userName: 'Ana Petit',
      code: 'FS-A-M',
      readAt: '2020-03-01T09:00:00.000Z',
      context: { binId: 'bin_a' },
    });
    await desk.open('trf_1');
    expect(desk.sessions()?.picking.state().kind).toBe('refused');
    api.one.mockResolvedValue(PREPARED);
    await desk.refresh();
    await tick();
    expect(api.sendPickScans).toHaveBeenCalledTimes(2);
    expect(desk.waiting()).toEqual([]);
  });

  it('une relecture ratée garde les chiffres et retient les gestes', async () => {
    const { desk, api } = boot(PREPARED);
    await desk.open('trf_1');
    api.one.mockRejectedValueOnce(new Error('réseau'));
    await desk.refresh();
    expect(desk.transfer()).toEqual(PREPARED);
    expect(desk.holdsBack()).toContain('plus à jour');
  });

  it('sans le droit d’écrire, aucune file ne s’ouvre', async () => {
    const { desk, open } = boot(PREPARED, ['folie_shop_stock:read']);
    await desk.open('trf_1');
    expect(open).not.toHaveBeenCalled();
  });

  it('compte ensemble les lectures des deux étapes', () => {
    const counts = new Map([
      ['transfer:trf_1:picking', 2],
      ['transfer:trf_1:arrival', 1],
      ['transfer:trf_2:arrival', 9],
    ]);
    expect(transferWaiting(counts, 'trf_1')).toBe(3);
  });
});
