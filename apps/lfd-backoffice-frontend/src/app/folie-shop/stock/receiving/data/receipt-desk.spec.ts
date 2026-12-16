import { TestBed } from '@angular/core/testing';
import type { FolieShopReceiptView, StaffPermission } from '@lfd/backoffice-contracts';
import { NEVER, of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { DurableDouble } from '../../scan/__tests__/scan-doubles';
import { ScanSession, type ScanSessionOptions } from '../../scan/data/scan-session';
import { ScanSessions } from '../../scan/data/scan-sessions.service';
import { grantReceiving, READY, STOCK_WRITE } from '../__tests__/receipt-fixture';
import { ReceiptDesk } from './receipt-desk';
import { ReceiptsService } from './receipts.service';

const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 5));

function boot(one: () => Promise<FolieShopReceiptView>, granted: readonly StaffPermission[]) {
  const store = new DurableDouble();
  const sendScans = vi.fn((_id: string, _payload: unknown) => of(undefined));
  const open = vi.fn(async (options: ScanSessionOptions) => {
    const session = new ScanSession(store, options);
    await session.start();
    return session;
  });
  TestBed.configureTestingModule({
    providers: [
      ReceiptDesk,
      grantReceiving(granted),
      { provide: ReceiptsService, useValue: { one, sendScans } },
      { provide: ScanSessions, useValue: { open } },
    ],
  });
  return { desk: TestBed.inject(ReceiptDesk), sendScans, open };
}

describe('ReceiptDesk', () => {
  it('envoie chaque lecture avec son état, puis relit la réception', async () => {
    const counted = {
      ...READY,
      lines: READY.lines.map((row) => (row.id === 'l3' ? { ...row, good: 5, gap: 1 } : row)),
    };
    const one = vi.fn<() => Promise<FolieShopReceiptView>>();
    one.mockResolvedValueOnce(READY).mockResolvedValue(counted);
    const { desk, sendScans } = boot(one, STOCK_WRITE);
    await desk.open('rcp_1');
    await desk.scan('376', 'damaged');
    await tick();
    expect(sendScans).toHaveBeenCalledWith('rcp_1', {
      scans: [{ scanId: expect.any(String), code: '376', condition: 'damaged' }],
    });
    expect(desk.receipt()).toEqual(counted);
    expect(desk.verdict()?.message).toContain('FS-B-S : 5 sur 4');
    expect(desk.holdsBack()).toBeNull();
  });

  it('ce qui attend retient les gestes finaux', async () => {
    const { desk, sendScans } = boot(async () => READY, STOCK_WRITE);
    sendScans.mockReturnValue(NEVER);
    await desk.open('rcp_1');
    await desk.scan('FS-B-S', 'good');
    expect(desk.waiting()).toHaveLength(1);
    expect(desk.holdsBack()).toContain('1 lecture');
  });

  it('une relecture ratée garde les chiffres, et retient la validation', async () => {
    const one = vi.fn<() => Promise<FolieShopReceiptView>>();
    one.mockResolvedValueOnce(READY).mockRejectedValueOnce(new Error('réseau'));
    const { desk } = boot(one, STOCK_WRITE);
    await desk.open('rcp_1');
    await desk.refresh();
    expect(desk.receipt()).toEqual(READY);
    expect(desk.stale()).toBe(true);
    expect(desk.holdsBack()).toContain('plus à jour');
    one.mockResolvedValue(READY);
    await desk.refresh();
    expect(desk.holdsBack()).toBeNull();
  });

  it('sans le droit d’écrire, aucune file ne s’ouvre', async () => {
    const { desk, open } = boot(async () => READY, ['folie_shop_stock:read']);
    await desk.open('rcp_1');
    expect(open).not.toHaveBeenCalled();
  });
});
