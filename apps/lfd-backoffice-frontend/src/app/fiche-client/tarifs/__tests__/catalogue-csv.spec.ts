import type {
  CustomerCataloguePriceView,
  CustomerCataloguePricesView,
} from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { catalogueCsv, catalogueFileName, priceOrigin } from '../catalogue-csv';

function item(extra: Partial<CustomerCataloguePriceView> = {}): CustomerCataloguePriceView {
  return {
    sku: 'VIE-001-1',
    name: 'Croissant',
    shelfName: 'Viennoiseries',
    unitPriceMillicents: 70_000,
    unitPriceTtcCents: 74,
    catalogPriceMillicents: 100_000,
    vatRatePercent: 5.5,
    saleUnit: 'piece',
    minQuantity: null,
    promotionNames: [],
    lockedReason: null,
    ...extra,
  };
}

const view = (items: readonly CustomerCataloguePriceView[]): CustomerCataloguePricesView => ({
  at: '2026-12-03T09:00:00.000Z',
  audience: 'pro',
  items,
});

describe('priceOrigin — ce qui fait le prix', () => {
  it('une promotion en cours se nomme', () => {
    expect(priceOrigin(item({ promotionNames: ['Fête', 'Hiver'] }))).toBe(
      'Promotion : Fête, Hiver',
    );
  });

  it('sous le tarif sans promotion : négocié ; au tarif : le tarif', () => {
    expect(priceOrigin(item())).toBe('Prix négocié');
    expect(priceOrigin(item({ catalogPriceMillicents: null }))).toBe('Tarif catalogue');
  });
});

describe('catalogueCsv', () => {
  const lines = (csv: string): string[] => csv.replace(/^\uFEFF/u, '').split('\r\n');

  it('commence par le BOM, dit le client et le jour des prix, puis l’en-tête', () => {
    const csv = catalogueCsv('Maison Remisée', view([item()]));
    expect(csv.startsWith('\uFEFF')).toBe(true);
    const [identity, blank, header] = lines(csv);
    expect(identity).toContain('Catalogue au prix de Maison Remisée');
    expect(identity).toContain('prix du 03/12/2026');
    expect(blank).toBe('');
    expect(header?.split(';')).toContain('Prix client HT');
  });

  it('écrit chaque article : prix à cinq décimales, TTC au centime, écart, TVA, origine', () => {
    const [, , , row] = lines(catalogueCsv('M', view([item()])));
    expect(row?.split(';')).toEqual([
      'VIE-001-1',
      'Croissant',
      'Viennoiseries',
      'pièce',
      '1,00000',
      '0,70000',
      '0,74',
      '-30,0 %',
      '5,5 %',
      '',
      'Prix négocié',
      'oui',
    ]);
  });

  it('un article au tarif : même prix des deux côtés, sans écart', () => {
    const [, , , row] = lines(catalogueCsv('M', view([item({ catalogPriceMillicents: null })])));
    const cells = row?.split(';') ?? [];
    expect(cells[4]).toBe(cells[5]);
    expect(cells[7]).toBe('');
    expect(cells[10]).toBe('Tarif catalogue');
  });

  it('dit le kilo, le minimum, et un article qui ne se commande pas', () => {
    const [, , , row] = lines(
      catalogueCsv(
        'M',
        view([item({ saleUnit: 'weight', minQuantity: 3, lockedReason: 'off_menu' })]),
      ),
    );
    const cells = row?.split(';') ?? [];
    expect(cells[3]).toBe('kg');
    expect(cells[9]).toBe('3');
    expect(cells[11]).toBe('non — Hors de la carte du site');
  });

  it('protège un nom qui porte un point-virgule', () => {
    const [, , , row] = lines(catalogueCsv('M', view([item({ name: 'Pain; seigle' })])));
    expect(row).toContain('"Pain; seigle"');
  });
});

describe('catalogueFileName', () => {
  it('assainit le nom et date le fichier', () => {
    expect(catalogueFileName('Maison Remisée / Lyon', view([]))).toBe(
      'catalogue-maison-remisee-lyon-2026-12-03.csv',
    );
    expect(catalogueFileName('!!!', view([]))).toBe('catalogue-client-2026-12-03.csv');
  });
});
