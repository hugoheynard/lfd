import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FolieShopStockLocationView, StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { NotifyService } from '../../../notify.service';
import { settled } from '../__tests__/settled';
import { LOCATIONS, ONLINE, WAREHOUSE } from '../__tests__/stock-fixture';
import { StockLocationsService } from '../data/stock-locations.service';
import { StockLocationPage } from './stock-location-page';

const READ: readonly StaffPermission[] = ['folie_shop_stock:read'];
const WRITE: readonly StaffPermission[] = [...READ, 'folie_shop_stock:write'];

const TRANSIT: FolieShopStockLocationView = {
  id: 'loc_t',
  kind: 'transit',
  name: 'Transit',
  hostedInId: null,
  status: 'active',
  bins: [{ id: 'bin_t', code: 'TRANSIT', founding: true, status: 'active' }],
};

async function render(shown: FolieShopStockLocationView, granted = WRITE) {
  const refused = vi.fn();
  const api = {
    one: vi.fn(async (id: string) => {
      const found = [shown, ...LOCATIONS].find((location) => location.id === id);
      if (found === undefined) {
        throw new Error('introuvable');
      }
      return found;
    }),
    addBin: vi.fn(async () => ({ id: 'bin_new' })),
    archiveBin: vi.fn(async () => {}),
    archive: vi.fn(async () => {}),
  };
  TestBed.configureTestingModule({
    imports: [StockLocationPage],
    providers: [
      provideRouter([]),
      {
        provide: PermissionsStore,
        useValue: { can: (permission: StaffPermission) => granted.includes(permission) },
      },
      { provide: NotifyService, useValue: { success: () => {}, error: () => {}, refused } },
      { provide: StockLocationsService, useValue: api },
    ],
  });
  const fixture = TestBed.createComponent(StockLocationPage);
  fixture.componentRef.setInput('id', shown.id);
  await settled(fixture);
  return {
    page: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    api,
    refused,
  };
}

describe('StockLocationPage', () => {
  it('propose d’archiver une adresse en service, jamais celle d’origine ni une archivée', async () => {
    const { root } = await render(WAREHOUSE);
    expect(root.textContent).toContain('Archivée');
    const archivable = [...root.querySelectorAll('[data-archive-bin]')].map((button) =>
      button.getAttribute('aria-label'),
    );
    expect(archivable).toEqual(['Archiver A-03-2']);
  });

  it('en lecture seule, ne montre aucun geste', async () => {
    const { root } = await render(WAREHOUSE, READ);
    expect(root.textContent).toContain('A-03-2');
    for (const gesture of ['[data-archive-bin]', '[data-add-bin]', '[data-archive]']) {
      expect(root.querySelector(gesture)).toBeNull();
    }
  });

  it('l’en-ligne montre son entrepôt et n’a pas d’adresse à lui', async () => {
    const { root } = await render(ONLINE);
    expect(root.textContent).toContain('Hébergé par Entrepôt de Lyon');
    expect(root.querySelector('[data-host]')?.getAttribute('href')).toBe(
      '/folie-shop/stock/emplacements/loc_w',
    );
    expect(root.querySelector('[data-shared-bins]')).not.toBeNull();
    expect(root.querySelector('[data-add-bin]')).toBeNull();
  });

  it('le transit ne s’archive pas et ne prend pas d’autre adresse', async () => {
    const { root } = await render(TRANSIT);
    expect(root.querySelector('[data-archive]')).toBeNull();
    expect(root.querySelector('[data-add-bin]')).toBeNull();
  });

  it('archivé, ne propose plus rien', async () => {
    const { root } = await render({ ...WAREHOUSE, status: 'archived' });
    expect(root.querySelector('[data-archived]')).not.toBeNull();
    expect(root.querySelector('[data-archive]')).toBeNull();
    expect(root.querySelector('[data-archive-bin]')).toBeNull();
  });

  it('ajoute une adresse puis relit l’emplacement', async () => {
    const { page, api } = await render(WAREHOUSE);
    page.newCode.set(' B-01 ');
    await page.addBin();
    expect(api.addBin).toHaveBeenCalledWith('loc_w', 'B-01');
    expect(page.newCode()).toBe('');
    expect(api.one).toHaveBeenCalledTimes(2);
  });

  it('refusée, l’adresse reste saisie et le refus est montré tel quel', async () => {
    const { page, api, refused } = await render(WAREHOUSE);
    const error = new Error('déjà prise');
    api.addBin.mockRejectedValueOnce(error);
    page.newCode.set('A-03-2');
    await page.addBin();
    expect(refused).toHaveBeenCalledWith(error, 'L’adresse n’a pas pu être ajoutée.');
    expect(page.newCode()).toBe('A-03-2');
  });

  it('dit l’échec du chargement', async () => {
    const { root } = await render({ ...ONLINE, hostedInId: 'loc_inconnu' });
    expect(root.textContent).toContain('Impossible de charger l’emplacement');
  });
});
