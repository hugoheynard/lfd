import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type {
  FolieShopStockLocationView,
  FolieShopStockWithBinsView,
  StaffPermission,
} from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { NotifyService } from '../../../notify.service';
import { settled } from '../__tests__/settled';
import { AT_ONLINE, AT_WAREHOUSE, LOCATIONS } from '../__tests__/stock-fixture';
import { StockLevelsService } from '../data/stock-levels.service';
import { StockLocationsService } from '../data/stock-locations.service';
import { StockDoubtsService } from '../doubts/data/stock-doubts.service';
import { StockPage } from './stock-page';

async function stockAt(id: string): Promise<readonly FolieShopStockWithBinsView[]> {
  return [AT_WAREHOUSE, AT_ONLINE].filter((row) => row.locationId === id);
}

async function render(
  options: {
    readonly emplacement?: string;
    readonly adresse?: string;
    readonly list?: () => Promise<readonly FolieShopStockLocationView[]>;
    readonly at?: typeof stockAt;
    readonly granted?: readonly StaffPermission[];
  } = {},
) {
  const at = vi.fn(options.at ?? stockAt);
  const granted = options.granted ?? ['folie_shop_stock:read', 'folie_shop_stock:write'];
  TestBed.configureTestingModule({
    imports: [StockPage],
    providers: [
      provideRouter([]),
      {
        provide: StockLocationsService,
        useValue: { list: options.list ?? (async () => LOCATIONS) },
      },
      { provide: StockLevelsService, useValue: { at } },
      {
        provide: PermissionsStore,
        useValue: { can: (permission: StaffPermission) => granted.includes(permission) },
      },
      { provide: StockDoubtsService, useValue: { raise: vi.fn() } },
      { provide: NotifyService, useValue: { success: vi.fn(), refused: vi.fn() } },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(StockPage);
  fixture.componentRef.setInput('emplacement', options.emplacement);
  fixture.componentRef.setInput('adresse', options.adresse);
  await settled(fixture);
  return {
    fixture,
    page: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    text: () => (fixture.nativeElement as HTMLElement).textContent,
    at,
    navigate,
  };
}

describe('StockPage', () => {
  it('ouvre le premier emplacement : physique, réservé, disponible et adresses', async () => {
    const { text, at } = await render();
    expect(at.mock.calls).toEqual([['loc_w']]);
    for (const shown of ['FS-K7M3QT-M-03', '15', '4', '11', 'A-03-2 (12), GENERAL (3)']) {
      expect(text()).toContain(shown);
    }
  });

  it('montre une étagère entière, en-ligne compris, et à qui est chaque pièce', async () => {
    const { text, at } = await render({ emplacement: 'loc_w', adresse: 'bin_a' });
    expect(at.mock.calls).toEqual([['loc_w'], ['loc_o']]);
    expect(text()).toContain('Adresse A-03-2');
    expect(text()).toContain('Site web');
  });

  it('une étagère d’entrepôt se signale vide, article par article, pas la quarantaine', async () => {
    const { root } = await render({ emplacement: 'loc_o', adresse: 'bin_a' });
    expect(root.querySelector('[data-empty-shelf]')?.getAttribute('aria-label')).toContain(
      'A-03-2 vide, article FS-K7M3QT-M-03',
    );
    TestBed.resetTestingModule();
    const inQuarantine = { ...AT_WAREHOUSE, locationId: 'loc_q' };
    const { root: quarantine } = await render({
      emplacement: 'loc_q',
      adresse: 'bin_q',
      at: async () => [
        { ...inQuarantine, bins: [{ binId: 'bin_q', binCode: 'QUARANTAINE', quantity: 1 }] },
      ],
    });
    expect(quarantine.textContent).toContain('FS-K7M3QT-M-03');
    expect(quarantine.querySelector('[data-empty-shelf]')).toBeNull();
  });

  it('sans le droit d’écrire, rien ne se signale', async () => {
    const { root } = await render({
      emplacement: 'loc_w',
      adresse: 'bin_a',
      granted: ['folie_shop_stock:read'],
    });
    expect(root.querySelector('app-empty-shelf-button')).toBeNull();
  });

  it('une autre adresse de la même étagère ne relit rien', async () => {
    const { fixture, text, at } = await render({ emplacement: 'loc_w', adresse: 'bin_a' });
    fixture.componentRef.setInput('adresse', 'bin_g');
    await settled(fixture);
    expect(at).toHaveBeenCalledTimes(2);
    expect(text()).toContain('Adresse GENERAL');
  });

  it('dit l’échec du stock, jamais « aucune pièce »', async () => {
    const { text } = await render({
      at: async () => {
        throw new Error('hors ligne');
      },
    });
    expect(text()).toContain('Impossible de charger le stock');
    expect(text()).not.toContain('Aucune pièce');
  });

  it('dit l’échec des emplacements, jamais « aucun emplacement »', async () => {
    const { text } = await render({
      list: async () => {
        throw new Error('hors ligne');
      },
    });
    expect(text()).toContain('Impossible de charger les emplacements');
    expect(text()).not.toContain('Aucun emplacement');
  });

  it('sans emplacement, mène à en ouvrir un', async () => {
    const { text, at } = await render({ list: async () => [] });
    expect(text()).toContain('Aucun emplacement en service');
    expect(at).not.toHaveBeenCalled();
  });

  it('ignore la réponse en retard de l’emplacement quitté', async () => {
    let release: (rows: readonly FolieShopStockWithBinsView[]) => void = () => {};
    const late = new Promise<readonly FolieShopStockWithBinsView[]>((resolve) => {
      release = resolve;
    });
    const { fixture, text } = await render({
      emplacement: 'loc_w',
      at: (id) => (id === 'loc_w' ? late : stockAt(id)),
    });
    fixture.componentRef.setInput('emplacement', 'loc_o');
    await settled(fixture);
    release([AT_WAREHOUSE]);
    await settled(fixture);
    expect(text()).toContain('A-03-2 (7)');
    expect(text()).not.toContain('A-03-2 (12)');
  });

  it('cherche une référence en majuscules, et garde le choix dans l’URL', async () => {
    const { page, navigate } = await render();
    page.searchedSku.set(' fs-k7m3qt-m-03 ');
    page.search();
    expect(navigate).toHaveBeenCalledWith(['/folie-shop/stock/articles', 'FS-K7M3QT-M-03']);
    await page.chooseBin('bin_a');
    expect(navigate).toHaveBeenLastCalledWith(['/folie-shop/stock/articles'], {
      queryParams: { emplacement: 'loc_w', adresse: 'bin_a' },
    });
  });
});
