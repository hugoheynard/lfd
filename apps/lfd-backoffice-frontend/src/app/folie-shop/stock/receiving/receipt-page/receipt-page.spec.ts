import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FolieShopReceiptView, StaffPermission } from '@lfd/backoffice-contracts';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../__tests__/settled';
import { LOCATIONS } from '../../__tests__/stock-fixture';
import { StockLocationsService } from '../../data/stock-locations.service';
import { DurableDouble } from '../../scan/__tests__/scan-doubles';
import { ScanSession, type ScanSessionOptions } from '../../scan/data/scan-session';
import { ScanSessions } from '../../scan/data/scan-sessions.service';
import { grantReceiving, RECEIPT, STOCK_WRITE } from '../__tests__/receipt-fixture';
import { ReceiptValuesService } from '../data/receipt-values.service';
import { ReceiptsService } from '../data/receipts.service';
import { ReceiptPage } from './receipt-page';

async function render(
  one: () => Promise<FolieShopReceiptView>,
  granted: readonly StaffPermission[],
) {
  const values = vi.fn(async () => ({
    id: 'rcp_1',
    shipmentReference: 'MSKU-1',
    status: 'counting' as const,
    currencies: [],
    entered: null,
  }));
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grantReceiving(granted),
      { provide: ReceiptsService, useValue: { one, sendScans: () => of(undefined) } },
      { provide: ReceiptValuesService, useValue: { one: values } },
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
  const fixture = TestBed.createComponent(ReceiptPage);
  fixture.componentRef.setInput('id', 'rcp_1');
  await settled(fixture);
  return { fixture, root: fixture.nativeElement as HTMLElement, values };
}

describe('ReceiptPage', () => {
  it('ouvre le comptage, le bandeau de la file et la validation', async () => {
    const { root, values } = await render(async () => RECEIPT, STOCK_WRITE);
    expect(root.textContent).toContain('Réception du conteneur MSKU-1');
    for (const part of [
      'app-receipt-counting-card',
      'app-scan-queue-banner',
      'app-receipt-set-aside-card',
      'app-receipt-unexpected-card',
      'app-receipt-validation-card',
    ]) {
      expect(root.querySelector(part), part).not.toBeNull();
    }
    expect(root.querySelector('app-receipt-value-card')).toBeNull();
    expect(values).not.toHaveBeenCalled();
  });

  it('la valeur ne se montre, et ne se demande, qu’avec son droit', async () => {
    const { root, values } = await render(
      async () => RECEIPT,
      [...STOCK_WRITE, 'folie_shop_stock_value:read'],
    );
    expect(root.querySelector('app-receipt-value-card')).not.toBeNull();
    expect(values).toHaveBeenCalledOnce();
  });

  it('validée, elle ne se compte plus', async () => {
    const { root } = await render(
      async () => ({ ...RECEIPT, status: 'validated', validatedAt: RECEIPT.openedAt }),
      STOCK_WRITE,
    );
    expect(root.querySelector('[data-validated]')).not.toBeNull();
    expect(root.querySelector('[data-labels]')?.getAttribute('href')).toBe(
      '/folie-shop/stock/etiquettes?reception=rcp_1',
    );
    expect(root.querySelector('app-receipt-counting-card')).toBeNull();
    expect(root.querySelector('app-scan-queue-banner')).toBeNull();
    expect(root.querySelector('app-receipt-validation-card')).toBeNull();
  });

  it('un échec de chargement rassure sur les lectures', async () => {
    const { root } = await render(() => Promise.reject(new Error('réseau')), STOCK_WRITE);
    expect(root.textContent).toContain('Impossible de charger la réception');
    expect(root.textContent).toContain('sont gardées');
  });
});
