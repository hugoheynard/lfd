import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type {
  FolieShopIncomingStockView,
  FolieShopItemStockView,
  FolieShopStockLocationView,
} from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { parisToday } from '../../../shared/paris-today';
import { settled } from '../__tests__/settled';
import { AT_WAREHOUSE, LOCATIONS } from '../__tests__/stock-fixture';
import { StockLevelsService } from '../data/stock-levels.service';
import { StockLocationsService } from '../data/stock-locations.service';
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

async function render(
  item: Partial<FolieShopItemStockView> | Error,
  list: () => Promise<readonly FolieShopStockLocationView[]> = async () => LOCATIONS,
) {
  TestBed.configureTestingModule({
    imports: [ItemStockPage],
    providers: [
      provideRouter([]),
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
