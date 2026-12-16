import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FolieShopStockCountView, StaffPermission } from '@lfd/backoffice-contracts';
import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { settled } from '../../__tests__/settled';
import { LOCATIONS } from '../../__tests__/stock-fixture';
import { StockLocationsService } from '../../data/stock-locations.service';
import { grantReceiving, STOCK_WRITE } from '../../receiving/__tests__/receipt-fixture';
import { DurableDouble } from '../../scan/__tests__/scan-doubles';
import { ScanSession, type ScanSessionOptions } from '../../scan/data/scan-session';
import { ScanSessions } from '../../scan/data/scan-sessions.service';
import { COUNT } from '../__tests__/count-fixture';
import { StockCountsService } from '../data/stock-counts.service';
import { CountPage } from './count-page';

async function render(
  one: () => Promise<FolieShopStockCountView>,
  granted: readonly StaffPermission[] = STOCK_WRITE,
) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grantReceiving(granted),
      { provide: StockCountsService, useValue: { one, sendScans: () => of(undefined) } },
      { provide: StockLocationsService, useValue: { list: async () => LOCATIONS } },
      {
        provide: ScanSessions,
        useValue: {
          open: async (options: ScanSessionOptions) => {
            const session = new ScanSession(new DurableDouble(), options);
            await session.start();
            return session;
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(CountPage);
  fixture.componentRef.setInput('id', 'cnt_1');
  await settled(fixture);
  return fixture.nativeElement as HTMLElement;
}

describe('CountPage', () => {
  it('en cours, ouvre le comptage, la file, les codes de côté et la fin', async () => {
    const root = await render(async () => ({ ...COUNT, sendBackReason: 'Recomptez A-03.' }));
    for (const part of [
      'app-scan-queue-banner',
      'app-count-scan-card',
      'app-count-set-aside-card',
      'app-count-lines-card',
      'app-count-finish-card',
    ]) {
      expect(root.querySelector(part), part).not.toBeNull();
    }
    expect(root.querySelector('[data-sent-back]')?.textContent).toContain('Recomptez A-03.');
    expect(root.textContent).not.toContain('€');
  });

  it('terminé au-dessus du seuil, attend ; le lien d’approbation suit le droit', async () => {
    const pending = async (): Promise<FolieShopStockCountView> => ({
      ...COUNT,
      status: 'pending_approval',
    });
    const counter = await render(pending);
    expect(counter.querySelector('[data-pending]')).not.toBeNull();
    expect(counter.querySelector('[data-approval-link]')).toBeNull();
    expect(counter.querySelector('app-count-scan-card')).toBeNull();
    TestBed.resetTestingModule();
    const approver = await render(pending, [...STOCK_WRITE, 'folie_shop_stock_value:read']);
    expect(approver.querySelector('[data-approval-link]')?.getAttribute('href')).toBe(
      '/folie-shop/stock/approbations/inventaires/cnt_1',
    );
  });

  it('validé, dit les promesses relâchées, et ne se touche plus', async () => {
    const root = await render(async () => ({
      ...COUNT,
      setAside: [],
      status: 'validated',
      validatedAt: COUNT.openedAt,
      releasedHolders: ['TR-2020-7'],
    }));
    expect(root.querySelector('[data-released]')?.textContent).toContain('TR-2020-7');
    expect(root.querySelector('app-count-finish-card')).toBeNull();
    expect(root.querySelector('app-scan-queue-banner')).toBeNull();
  });

  it('en lecture seule, rien à compter', async () => {
    const root = await render(async () => COUNT, ['folie_shop_stock:read']);
    expect(root.querySelector('app-count-scan-card, app-count-finish-card')).toBeNull();
    expect(root.querySelector('app-count-lines-card')).not.toBeNull();
  });

  it('un échec de chargement rassure sur les lectures', async () => {
    const root = await render(() => Promise.reject(new Error('réseau')));
    expect(root.textContent).toContain('Impossible de charger l’inventaire');
    expect(root.textContent).toContain('sont gardées');
  });
});
