import { TestBed } from '@angular/core/testing';
import type { FolieShopStockCountView, StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { grantReceiving, STOCK_WRITE } from '../../receiving/__tests__/receipt-fixture';
import { DurableDouble, httpError, ServerDouble } from '../../scan/__tests__/scan-doubles';
import type { QueuedReading } from '../../scan/data/scan-reading';
import { ScanSession, type ScanSessionOptions } from '../../scan/data/scan-session';
import { ScanSessions } from '../../scan/data/scan-sessions.service';
import { COUNT } from '../__tests__/count-fixture';
import { CountDesk } from './count-desk';
import { StockCountsService } from './stock-counts.service';

const BIN = { id: 'bin_a', code: 'A-03-2' };

async function open(
  count: FolieShopStockCountView = COUNT,
  granted: readonly StaffPermission[] = STOCK_WRITE,
  store = new DurableDouble(),
) {
  const server = new ServerDouble();
  const one = vi.fn(async () => count);
  const sendScans = vi.fn(
    (_id: string, { scans }: { scans: readonly { scanId: string; code: string }[] }) =>
      server.send(scans as readonly QueuedReading[]),
  );
  const sessions = {
    open: vi.fn(async (options: ScanSessionOptions) => {
      const session = new ScanSession(store, options);
      await session.start();
      return session;
    }),
  };
  TestBed.configureTestingModule({
    providers: [
      CountDesk,
      grantReceiving(granted),
      { provide: StockCountsService, useValue: { one, sendScans } },
      { provide: ScanSessions, useValue: sessions },
    ],
  });
  const desk = TestBed.inject(CountDesk);
  await desk.open('cnt_1');
  return { desk, one, sendScans, server, sessions };
}

describe('CountDesk', () => {
  it('envoie la lecture avec son adresse, puis relit', async () => {
    const { desk, one, sendScans } = await open();
    await desk.scan('fs-a', BIN);
    await vi.waitFor(() => expect(one).toHaveBeenCalledTimes(2));
    expect(sendScans.mock.calls[0]?.[1].scans).toEqual([
      { scanId: expect.any(String), binId: 'bin_a', code: 'FS-A', ageSeconds: expect.any(Number) },
    ]);
    expect(desk.holdsBack()).toBeNull();
  });

  it('un article hors de la liste n’entre pas dans la file : il ferait refuser tout l’envoi', async () => {
    const { desk, sendScans } = await open({ ...COUNT, scope: { kind: 'items', skus: ['FS-A'] } });
    await desk.scan('FS-Z', BIN);
    expect(desk.verdict()?.tone).toBe('refused');
    expect(sendScans).not.toHaveBeenCalled();
    expect(desk.waiting()).toEqual([]);
  });

  it('ce qui attend, d’une autre personne compris, retient les gestes finaux', async () => {
    const store = new DurableDouble();
    await store.add({
      scanId: 's1',
      sessionId: 'count:cnt_1',
      userId: 'u2',
      userName: 'Bob',
      code: 'FS-A',
      readAt: '2020-03-01T09:00:00.000Z',
      context: { binId: 'bin_a' },
    });
    const { desk, server } = await open(COUNT, STOCK_WRITE, store);
    expect(desk.holdsBack()).toContain('Bob');
    server.next.push({ refuse: httpError(409, 'Inventaire terminé.') });
    await desk.scan('FS-A', BIN);
    await vi.waitFor(() => expect(desk.session()?.state().kind).toBe('refused'));
    expect(desk.holdsBack()).toContain('1 lecture de ce poste');
  });

  it('une relecture ratée garde les chiffres, et le dit', async () => {
    const { desk, one } = await open();
    one.mockRejectedValueOnce(new Error('réseau'));
    await desk.refresh();
    expect(desk.count()).toBe(COUNT);
    expect(desk.stale()).toBe(true);
    expect(desk.holdsBack()).toContain('ne sont plus à jour');
  });

  it('en lecture seule, n’ouvre pas la file', async () => {
    const { sessions } = await open(COUNT, ['folie_shop_stock:read']);
    expect(sessions.open).not.toHaveBeenCalled();
  });
});
