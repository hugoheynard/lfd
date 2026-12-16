import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type {
  FolieShopArchivedProductStockView,
  FolieShopVariantWithoutStockView,
} from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { settled } from '../__tests__/settled';
import { StockCatalogueService } from '../data/stock-catalogue.service';
import { StockWatchPage } from './stock-watch-page';

const LEFT: FolieShopArchivedProductStockView = {
  sku: 'FS-AAAAAA-01',
  productId: 'prd_1',
  productName: { fr: 'Tasse 2025' },
  pieces: 42,
};
const MISSING: FolieShopVariantWithoutStockView = {
  sku: 'FS-BBBBBB-L-02',
  productId: 'prd_2',
  productName: { fr: 'T-shirt Folie' },
  productPublished: true,
};

async function render(api: {
  readonly archivedProducts: () => Promise<readonly FolieShopArchivedProductStockView[]>;
  readonly withoutStock: () => Promise<readonly FolieShopVariantWithoutStockView[]>;
}) {
  TestBed.configureTestingModule({
    imports: [StockWatchPage],
    providers: [provideRouter([]), { provide: StockCatalogueService, useValue: api }],
  });
  const fixture = TestBed.createComponent(StockWatchPage);
  await settled(fixture);
  return (fixture.nativeElement as HTMLElement).textContent;
}

describe('StockWatchPage', () => {
  it('montre les pièces d’un produit archivé et les déclinaisons sans stock', async () => {
    const text = await render({
      archivedProducts: async () => [LEFT],
      withoutStock: async () => [MISSING],
    });
    for (const shown of ['Tasse 2025', '42', 'T-shirt Folie', 'FS-BBBBBB-L-02', 'En ligne']) {
      expect(text).toContain(shown);
    }
  });

  it('une liste en échec ne cache pas l’autre et ne se dit pas vide', async () => {
    const text = await render({
      archivedProducts: async () => {
        throw new Error('hors ligne');
      },
      withoutStock: async () => [MISSING],
    });
    expect(text).toContain('Impossible de charger les produits archivés');
    expect(text).not.toContain('Aucune pièce d’un produit archivé');
    expect(text).toContain('T-shirt Folie');
  });
});
