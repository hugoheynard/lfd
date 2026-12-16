import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type {
  FolieShopIncomingStockView,
  FolieShopItemStockView,
  FolieShopStockLocationView,
  StaffPermission,
} from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { parisToday } from '../../../shared/paris-today';
import { settled } from '../__tests__/settled';
import { AT_WAREHOUSE, LOCATIONS } from '../__tests__/stock-fixture';
import { StockLevelsService } from '../data/stock-levels.service';
import { StockLocationsService } from '../data/stock-locations.service';
import { StockValueService } from '../value/data/stock-value.service';
import { ItemStockPage } from './item-stock-page';

const DAY_MS = 86_400_000;

function arriving(inDays: number): FolieShopIncomingStockView {
  return {
    sku: AT_WAREHOUSE.sku,
    locationId: 'loc_w',
    pieces: 40,
    expectedOn: parisToday(new Date(Date.now() + inDays * DAY_MS)),
    source: { kind: 'shipment', id: 'shp_1', reference: 'CT-12' },
  };
}

const READ: readonly StaffPermission[] = ['folie_shop_stock:read'];

async function render(
  item: Partial<FolieShopItemStockView> | Error,
  list: () => Promise<readonly FolieShopStockLocationView[]> = async () => LOCATIONS,
  granted = READ,
  value = vi.fn(async (): Promise<unknown> => undefined),
) {
  TestBed.configureTestingModule({
    imports: [ItemStockPage],
    providers: [
      provideRouter([]),
      {
        provide: PermissionsStore,
        useValue: { can: (permission: StaffPermission) => granted.includes(permission) },
      },
      { provide: StockValueService, useValue: { item: value } },
      { provide: StockLocationsService, useValue: { list } },
      {
        provide: StockLevelsService,
        useValue: {
          item: async (sku: string) => {
            if (item instanceof Error) {
              throw item;
            }
            return { sku, locations: [], incoming: [], ...item };
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(ItemStockPage);
  fixture.componentRef.setInput('sku', AT_WAREHOUSE.sku);
  await settled(fixture);
  return fixture.nativeElement as HTMLElement;
}

describe('ItemStockPage', () => {
  it('sans le droit de la valeur, ni carte ni appel ; avec, la valeur de l’article', async () => {
    const value = vi.fn(async () => ({
      sku: AT_WAREHOUSE.sku,
      article: null,
      pieces: 15,
      valueMillicents: '15000000',
      averageMillicents: '1000000',
      locations: [],
    }));
    const without = await render({ locations: [AT_WAREHOUSE] }, undefined, READ, value);
    expect(without.querySelector('app-item-value-card')).toBeNull();
    expect(value).not.toHaveBeenCalled();
    TestBed.resetTestingModule();
    const granted: readonly StaffPermission[] = [...READ, 'folie_shop_stock_value:read'];
    const root = await render({ locations: [AT_WAREHOUSE] }, undefined, granted, value);
    expect(value).toHaveBeenCalledExactlyOnceWith(AT_WAREHOUSE.sku);
    expect(root.querySelector('app-item-value-card')?.textContent).toContain('150,00');
  });

  it('un kit monté à la vente dit que son disponible se calcule, sans zéro ni valeur', async () => {
    const value = vi.fn(async (): Promise<unknown> => undefined);
    const kit = { ...AT_WAREHOUSE, onHand: 0, reserved: 0, available: 6, computed: true, bins: [] };
    const granted: readonly StaffPermission[] = [...READ, 'folie_shop_stock_value:read'];
    const root = await render({ locations: [kit] }, undefined, granted, value);
    expect(root.textContent).toContain('Calculé d’après ses composants');
    const cells = [...root.querySelectorAll('td')].map((cell) => cell.textContent.trim());
    expect(cells).toContain('6');
    expect(cells).not.toContain('0');
    expect(value).not.toHaveBeenCalled();
  });

  it('montre les pièces de chaque emplacement, et l’à venir vers son nom', async () => {
    const root = await render({ locations: [AT_WAREHOUSE], incoming: [arriving(5)] });
    expect(root.textContent).toContain('A-03-2 (12), GENERAL (3)');
    expect(root.textContent).toContain('Conteneur CT-12');
    expect(root.textContent).toContain('Entrepôt de Lyon');
    expect(root.textContent).not.toContain('En retard');
  });

  it('écrit « En retard » une fois le jour passé', async () => {
    const root = await render({ incoming: [arriving(-3)] });
    expect(root.textContent).toContain('En retard');
  });

  it('garde les pièces à l’écran quand les noms manquent, et le dit', async () => {
    const root = await render({ locations: [AT_WAREHOUSE], incoming: [arriving(5)] }, async () => {
      throw new Error('hors ligne');
    });
    expect(root.querySelector('[data-names-missing]')).not.toBeNull();
    expect(root.textContent).toContain('Nom indisponible');
    expect(root.textContent).toContain('Conteneur CT-12');
  });

  it('sans rien, invite à vérifier la référence', async () => {
    const root = await render({});
    expect(root.textContent).toContain('vérifiez la référence');
  });

  it('dit l’échec, jamais « aucune pièce »', async () => {
    const root = await render(new Error('hors ligne'));
    expect(root.textContent).toContain('Impossible de charger le stock de l’article');
    expect(root.textContent).not.toContain('Aucune pièce');
  });
});
