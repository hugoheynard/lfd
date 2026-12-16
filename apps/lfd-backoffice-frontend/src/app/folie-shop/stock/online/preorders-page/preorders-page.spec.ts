import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type {
  FolieShopPreorderQuotaView,
  FolieShopStockLocationView,
  StaffPermission,
} from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../__tests__/settled';
import { LOCATIONS, WAREHOUSE } from '../../__tests__/stock-fixture';
import { StockLocationsService } from '../../data/stock-locations.service';
import {
  grantReceiving,
  panelsDouble,
  STOCK_WRITE,
} from '../../receiving/__tests__/receipt-fixture';
import { QUOTA } from '../__tests__/online-fixture';
import { PreorderQuotasService } from '../data/preorder-quotas.service';
import { PreordersPage } from './preorders-page';

async function render(
  options: {
    readonly quotas?: () => Promise<readonly FolieShopPreorderQuotaView[]>;
    readonly locations?: readonly FolieShopStockLocationView[];
    readonly granted?: readonly StaffPermission[];
  } = {},
) {
  const list = vi.fn(options.quotas ?? (async () => [QUOTA]));
  const panels = panelsDouble(true);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grantReceiving(options.granted ?? STOCK_WRITE),
      panels.provider,
      { provide: PreorderQuotasService, useValue: { list } },
      {
        provide: StockLocationsService,
        useValue: { list: async () => options.locations ?? LOCATIONS },
      },
    ],
  });
  const fixture = TestBed.createComponent(PreordersPage);
  await settled(fixture);
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, page: fixture.componentInstance, root, list, open: panels.open };
}

describe('PreordersPage', () => {
  it('dit ce qui se vend d’avance, ce qui arrive, et que rien n’est branché', async () => {
    const { fixture, root } = await render();
    expect(root.querySelector('[data-not-connected]')).not.toBeNull();
    expect(root.querySelector('tbody')?.textContent).toMatch(/50.*12.*38.*80, dès le 1er mars/su);
    expect(root.querySelector('[data-overpromised]')).toBeNull();
    root.querySelector<HTMLButtonElement>('button[aria-expanded="false"]')?.click();
    await settled(fixture);
    expect(root.textContent).toContain('WEB-1002/1');
  });

  it('signale un dépassement sous sa ligne', async () => {
    const { root } = await render({
      quotas: async () => [{ ...QUOTA, incoming: 30, overpromised: true }],
    });
    expect(root.querySelector('[data-overpromised]')?.textContent).toContain('que 30');
  });

  it('ouvre une précommande avec l’entrepôt où les pièces arrivent, puis relit', async () => {
    const { page, open, list } = await render();
    await page.edit(null);
    expect(open.mock.calls[0]?.[1].data).toEqual({
      quota: null,
      quotas: [QUOTA],
      places: [
        { id: 'loc_o', name: 'Site web', warehouse: { id: 'loc_w', name: 'Entrepôt de Lyon' } },
      ],
      sourceIds: ['loc_w', 'loc_o'],
    });
    expect(list).toHaveBeenCalledTimes(2);
  });

  it('sans emplacement en ligne, mène aux emplacements ; en lecture seule, aucun geste', async () => {
    const { root } = await render({ quotas: async () => [], locations: [WAREHOUSE] });
    expect(root.textContent).toContain('Aucun emplacement en ligne');
    expect(root.querySelector('[data-open]')).toBeNull();
    TestBed.resetTestingModule();
    const reader = await render({ granted: ['folie_shop_stock:read'] });
    expect(reader.root.textContent).toContain('FS-A-M');
    expect(reader.root.querySelector('[data-open], [data-edit]')).toBeNull();
  });

  it('une panne se dit', async () => {
    const { root } = await render({ quotas: () => Promise.reject(new Error('réseau')) });
    expect(root.textContent).toContain('Impossible de charger les précommandes');
  });
});
