import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type {
  FolieShopListedStatus,
  FolieShopStockLocationView,
  StaffPermission,
} from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { settled } from '../__tests__/settled';
import { LOCATIONS, QUARANTINE } from '../__tests__/stock-fixture';
import { StockLocationsPage } from './stock-locations-page';
import { StockLocationsService } from '../data/stock-locations.service';

const OLD: FolieShopStockLocationView = {
  ...QUARANTINE,
  id: 'loc_old',
  name: 'Ancienne quarantaine',
  status: 'archived',
};

async function render(
  granted: readonly StaffPermission[],
  list = async (status: FolieShopListedStatus): Promise<readonly FolieShopStockLocationView[]> =>
    status === 'active' ? LOCATIONS : [OLD],
) {
  TestBed.configureTestingModule({
    imports: [StockLocationsPage],
    providers: [
      provideRouter([]),
      {
        provide: PermissionsStore,
        useValue: { can: (permission: StaffPermission) => granted.includes(permission) },
      },
      { provide: StockLocationsService, useValue: { list } },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(StockLocationsPage);
  await settled(fixture);
  return {
    fixture,
    page: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    navigate,
  };
}

describe('StockLocationsPage', () => {
  it('dit l’entrepôt qui héberge l’en-ligne et la quarantaine', async () => {
    const { root } = await render(['folie_shop_stock:read']);
    const row = [...root.querySelectorAll('tr')].find((tr) => tr.textContent.includes('Site web'));
    expect(row?.textContent).toContain('Entrepôt de Lyon');
    expect(row?.textContent).toContain('Celles de l’entrepôt');
  });

  it('archivé, nomme encore un hôte en service', async () => {
    const { fixture, page, root } = await render(['folie_shop_stock:read']);
    page.tab.set('archived');
    await settled(fixture);
    expect(root.textContent).toContain('Ancienne quarantaine');
    expect(root.textContent).toContain('Entrepôt de Lyon');
    expect(root.textContent).not.toContain('Site web');
  });

  it('ne propose d’ouvrir un emplacement qu’à qui peut écrire', async () => {
    const reader = await render(['folie_shop_stock:read']);
    expect(reader.root.querySelector('[data-open-location]')).toBeNull();
    TestBed.resetTestingModule();
    const writer = await render(['folie_shop_stock:read', 'folie_shop_stock:write']);
    expect(writer.root.querySelector('[data-open-location]')).not.toBeNull();
  });

  it('dit l’échec, jamais « aucun emplacement »', async () => {
    const { root } = await render(['folie_shop_stock:read'], async () => {
      throw new Error('hors ligne');
    });
    expect(root.textContent).toContain('Impossible de charger les emplacements');
    expect(root.textContent).not.toContain('Aucun emplacement');
  });
});
