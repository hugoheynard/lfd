import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FolieShopTransferView, StaffPermission } from '@lfd/backoffice-contracts';
import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { LOCATIONS } from '../../__tests__/stock-fixture';
import { settled } from '../../__tests__/settled';
import { StockLevelsService } from '../../data/stock-levels.service';
import { StockLocationsService } from '../../data/stock-locations.service';
import { grantReceiving, STOCK_WRITE } from '../../receiving/__tests__/receipt-fixture';
import { DurableDouble } from '../../scan/__tests__/scan-doubles';
import { ScanSession, type ScanSessionOptions } from '../../scan/data/scan-session';
import { ScanSessions } from '../../scan/data/scan-sessions.service';
import { DRAFT, PICKING_LIST, PREPARED, queued, SHIPPED } from '../__tests__/transfer-fixture';
import { TransfersService } from '../data/transfers.service';
import { TransferPage } from './transfer-page';

async function render(
  one: () => Promise<FolieShopTransferView>,
  granted: readonly StaffPermission[] = STOCK_WRITE,
  store = new DurableDouble(),
) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grantReceiving(granted),
      {
        provide: TransfersService,
        useValue: {
          one,
          pickingList: async () => PICKING_LIST,
          sendPickScans: () => of(undefined),
          sendArrivalScans: () => of(undefined),
        },
      },
      { provide: StockLevelsService, useValue: { at: async () => [] } },
      { provide: StockLocationsService, useValue: { list: async () => LOCATIONS } },
      {
        provide: ScanSessions,
        useValue: {
          open: async (options: ScanSessionOptions) => {
            const session = new ScanSession(store, options);
            await session.start();
            return session;
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(TransferPage);
  fixture.componentRef.setInput('id', 'trf_1');
  await settled(fixture);
  const root = fixture.nativeElement as HTMLElement;
  const parts = [...root.querySelectorAll('.sections > *')].map((part) => part.localName);
  return { root, parts };
}

describe('TransferPage', () => {
  it('montre à chaque étape son travail', async () => {
    const draft = await render(async () => DRAFT);
    expect(draft.parts).toEqual([
      'app-transfer-summary-card',
      'app-transfer-lines-card',
      'app-transfer-steps-card',
    ]);
    TestBed.resetTestingModule();
    const prepared = await render(async () => PREPARED);
    expect(prepared.parts).toContain('app-transfer-scan-card');
    expect(prepared.parts).toContain('app-transfer-picking-card');
    expect(prepared.root.querySelectorAll('app-scan-queue-banner')).toHaveLength(1);
    TestBed.resetTestingModule();
    const shipped = await render(async () => SHIPPED);
    expect(shipped.parts).toContain('app-transfer-arrival-card');
    TestBed.resetTestingModule();
    const received = await render(async () => ({ ...SHIPPED, status: 'received' }));
    expect(received.parts).toEqual(['app-transfer-summary-card', 'app-transfer-outcome-card']);
  });

  it('qui ne fait que lire n’a ni scan, ni étape', async () => {
    const { parts } = await render(async () => PREPARED, ['folie_shop_stock:read']);
    expect(parts).toEqual(['app-transfer-summary-card', 'app-transfer-picking-card']);
  });

  it('expédié ailleurs, ce qu’une autre personne a laissé du prélèvement reste visible', async () => {
    const store = new DurableDouble();
    await store.add({ ...queued('FS-A-M', 'bin_a'), userId: 'u2', userName: 'Bob Martin' });
    const { root } = await render(async () => SHIPPED, STOCK_WRITE, store);
    expect(root.querySelectorAll('app-scan-queue-banner')).toHaveLength(2);
    expect(root.textContent).toContain('Lectures du prélèvement restées sur ce poste');
    expect(root.textContent).toContain('1 lecture de Bob Martin attend sa reconnexion');
  });

  it('un échec de chargement rassure sur les lectures', async () => {
    const { root } = await render(() => Promise.reject(new Error('réseau')));
    expect(root.textContent).toContain('Impossible de charger le transfert');
    expect(root.textContent).toContain('sont gardées');
  });
});
