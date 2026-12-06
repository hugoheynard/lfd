import type { CatalogFamilyView, CatalogItemView } from '@lfd/contracts';
import type { ProductionForecastView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { shelfGrouping } from '../__tests__/shelf-grouping-fixture';
import { forecastRayons as servedRayons, totalOfRayons } from './previsionnel-matrix';

/**
 * La matrice rangée comme le serveur la range en mode boutique : les attentes
 * d'avant le rangement servi (plan des postes, § 3.7) restent les mêmes.
 */
function forecastRayons(
  forecast: ProductionForecastView,
  catalogue: readonly CatalogItemView[],
  shelvesKnown = true,
) {
  return servedRayons(
    forecast,
    shelfGrouping(
      forecast.lines.map((line) => line.sku),
      shelvesKnown ? catalogue : null,
      forecast.showSubcategories === true,
    ),
  );
}

const DAYS = ['2026-09-03', '2026-09-04', '2026-09-05'];

function view(
  lines: readonly {
    sku: string;
    productName: string;
    quantities: readonly number[];
    saleUnit?: 'piece' | 'weight';
  }[],
  peakDate: string | null = null,
): ProductionForecastView {
  return {
    days: DAYS.map((date) => ({
      date,
      totalUnits: 0,
      orderCount: 0,
      resupplyUnits: 0,
      closed: false,
      state: 'open',
      closesAt: null,
    })),
    lines: lines.map((line) => ({
      saleUnit: 'piece' as const,
      ...line,
      resupplyQuantities: line.quantities.map(() => 0),
      totalUnits: line.quantities.reduce((sum, quantity) => sum + quantity, 0),
    })),
    peakDate,
    totalUnits: 0,
  };
}

/** Des familles opaques, telles que le référentiel les livre : un id, un nom, un rang. */
const VIENNOISERIES: CatalogFamilyView = { id: 'fam_01J9V1', name: 'Viennoiseries', position: 1 };
const CHOCOLATS: CatalogFamilyView = {
  id: 'fam_01J9C5',
  name: 'Chocolat & confiserie',
  position: 5,
};

function item(sku: string, family: CatalogFamilyView | null): CatalogItemView {
  return { sku, name: sku, unitPriceMillicents: 0, vatRate: 5.5, family, category: null };
}

describe('forecastRayons', () => {
  it("range les rayons dans l'ordre du référentiel, pas par poids", () => {
    const rayons = forecastRayons(
      view([
        { sku: 'CHO-1', productName: 'Tablette', quantities: [900, 0, 0] },
        { sku: 'VIE-1', productName: 'Croissant', quantities: [10, 0, 0] },
      ]),
      [item('CHO-1', CHOCOLATS), item('VIE-1', VIENNOISERIES)],
    );
    expect(rayons.map((rayon) => rayon.label)).toEqual(['Viennoiseries', 'Chocolat & confiserie']);
  });

  /**
   * Régression : l'union fermée des rayons a mis le catalogue pro en 500 le
   * 2026-09-26, le jour où le référentiel a livré une famille qu'elle ne
   * connaissait pas. Une famille neuve est un rayon comme les autres.
   */
  it('fait un rayon d’une famille que le front ne connaît pas', () => {
    const galettes: CatalogFamilyView = { id: 'fam_NEUVE', name: 'Galettes', position: 3 };
    const rayons = forecastRayons(
      view([{ sku: 'GAL-1', productName: 'Galette des rois', quantities: [4, 0, 0] }]),
      [item('GAL-1', galettes)],
    );
    expect(rayons.map((rayon) => rayon.label)).toEqual(['Galettes']);
    expect(rayons[0]?.key).toBe(galettes.id);
  });

  it("trie les produits d'un rayon par quantité décroissante, puis par nom", () => {
    const rayons = forecastRayons(
      view([
        { sku: 'VIE-1', productName: 'Croissant', quantities: [10, 0, 0] },
        { sku: 'VIE-2', productName: 'Pain au chocolat', quantities: [40, 0, 0] },
        { sku: 'VIE-3', productName: 'Chausson', quantities: [40, 0, 0] },
      ]),
      [item('VIE-1', VIENNOISERIES), item('VIE-2', VIENNOISERIES), item('VIE-3', VIENNOISERIES)],
    );
    expect(rayons[0]?.lines.map((line) => line.productName)).toEqual([
      'Chausson',
      'Pain au chocolat',
      'Croissant',
    ]);
  });

  it('somme le rayon colonne par colonne, et pas seulement en total', () => {
    const rayons = forecastRayons(
      view([
        { sku: 'VIE-1', productName: 'Croissant', quantities: [10, 5, 0] },
        { sku: 'VIE-2', productName: 'Pain au chocolat', quantities: [2, 0, 7] },
      ]),
      [item('VIE-1', VIENNOISERIES), item('VIE-2', VIENNOISERIES)],
    );
    expect(rayons[0]?.quantities).toEqual([12, 5, 7]);
    expect(rayons[0]?.totalUnits).toBe(24);
    expect(totalOfRayons(rayons)).toBe(24);
  });

  /**
   * Un SKU que le catalogue ne connaît plus ne disparaît pas : il tomberait
   * sinon des totaux du fournil sans que rien le dise.
   */
  it('range hors catalogue un SKU que le catalogue ne connaît plus, en FIN de liste', () => {
    const rayons = forecastRayons(
      view([
        { sku: 'VIE-1', productName: 'Croissant', quantities: [10, 0, 0] },
        { sku: 'XXX-9', productName: 'Produit retiré', quantities: [3, 0, 0] },
      ]),
      [item('VIE-1', VIENNOISERIES)],
    );
    expect(rayons.map((rayon) => rayon.label)).toEqual(['Viennoiseries', 'Hors catalogue']);
    expect(rayons[1]?.key).toBe('?');
    expect(totalOfRayons(rayons)).toBe(13);
  });

  /**
   * 🔴 Une lecture de catalogue en échec rangeait TOUT sous « Hors catalogue »,
   * c'est-à-dire affirmait que le fournil fabrique des produits retirés de la
   * vente. Un mensonge plausible est le pire : rien à l'écran ne disait qu'il
   * venait d'une panne.
   */
  it("ne dit pas « hors catalogue » quand le catalogue n'a pas pu être lu", () => {
    const rayons = forecastRayons(
      view([{ sku: 'VIE-1', productName: 'Croissant', quantities: [10, 0, 0] }]),
      [],
      false,
    );
    expect(rayons.map((rayon) => rayon.label)).toEqual(['Rayon inconnu']);
  });

  it('donne à chaque ligne autant de cases que de jours, quoi que dise la ligne', () => {
    const rayons = forecastRayons(
      view([{ sku: 'VIE-1', productName: 'Croissant', quantities: [10, 0, 0] }]),
      [item('VIE-1', VIENNOISERIES)],
    );
    expect(rayons[0]?.lines[0]?.cells).toHaveLength(DAYS.length);
  });

  it('pastille une quantité bien au-delà de la moyenne du produit', () => {
    const rayons = forecastRayons(
      view([{ sku: 'VIE-1', productName: 'Croissant', quantities: [10, 10, 400] }]),
      [item('VIE-1', VIENNOISERIES)],
    );
    expect(rayons[0]?.lines[0]?.cells.map((cell) => cell.exceptional)).toEqual([
      false,
      false,
      true,
    ]);
  });

  /**
   * La moyenne se prend sur les jours ACTIFS : un produit livré le seul samedi
   * serait sinon « exceptionnel » chaque semaine, et la pastille deviendrait du
   * bruit qu'on cesse de lire.
   */
  /**
   * Trouvé en REGARDANT la grille : sur la colonne du pic, presque chaque
   * produit dépasse deux fois sa moyenne — c'est la définition d'un pic. La
   * mention s'y répétait ligne après ligne, à côté d'une colonne déjà teintée
   * et déjà nommée « pic », et cessait donc d'être un signal.
   */
  it('ne pastille rien sur la colonne du pic, qui est déjà annoncée', () => {
    const rayons = forecastRayons(
      view([{ sku: 'VIE-1', productName: 'Croissant', quantities: [10, 10, 400] }], DAYS[2]),
      [item('VIE-1', VIENNOISERIES)],
    );
    expect(rayons[0]?.lines[0]?.cells.every((cell) => !cell.exceptional)).toBe(true);
  });

  it("ne pastille pas un produit qui ne sort qu'un jour", () => {
    const rayons = forecastRayons(
      view([{ sku: 'VIE-1', productName: 'Croissant', quantities: [0, 0, 400] }]),
      [item('VIE-1', VIENNOISERIES)],
    );
    expect(rayons[0]?.lines[0]?.cells.every((cell) => !cell.exceptional)).toBe(true);
  });

  it('rend une liste vide plutôt que des rayons vides quand rien ne sort', () => {
    expect(forecastRayons(view([]), [])).toEqual([]);
    expect(totalOfRayons([])).toBe(0);
  });
});

/** P6 de `vente-au-poids.md` : une case dit « 1,25 kg », un rayon compte une pièce. */
describe('forecastRayons — au poids', () => {
  const catalogue = [item('VIE-1', VIENNOISERIES), item('VIE-SAU', VIENNOISERIES)];

  it('écrit les grammes en kilos dans la case, et compte une pièce par jour au rayon', () => {
    const [rayon] = forecastRayons(
      view([
        { sku: 'VIE-1', productName: 'Croissant', quantities: [10, 0, 4] },
        { sku: 'VIE-SAU', productName: 'Saumon', quantities: [1250, 500, 0], saleUnit: 'weight' },
      ]),
      catalogue,
    );

    const salmon = rayon?.lines.find((line) => line.sku === 'VIE-SAU');
    expect(salmon?.cells.map((cell) => cell.label)).toEqual(['1,25 kg', '500 g', '0 g']);
    expect(rayon?.quantities).toEqual([11, 1, 4]);
    expect(rayon?.totalUnits).toBe(16);
    expect(totalOfRayons(rayon === undefined ? [] : [rayon])).toBe(16);
  });

  it('ne range pas un article au poids devant les croissants à cause de ses grammes', () => {
    const [rayon] = forecastRayons(
      view([
        { sku: 'VIE-SAU', productName: 'Saumon', quantities: [9000, 0, 0], saleUnit: 'weight' },
        { sku: 'VIE-1', productName: 'Croissant', quantities: [10, 0, 0] },
      ]),
      catalogue,
    );

    expect(rayon?.lines.map((line) => line.sku)).toEqual(['VIE-1', 'VIE-SAU']);
  });
});

describe('forecastRayons — catégories racine (2026-10-30)', () => {
  const VIEN_ROOT = { id: 'fam_vien', name: 'Viennoiserie', position: 1 };
  const FINE: CatalogFamilyView = {
    id: 'fam_fine',
    name: 'Viennoiserie fine',
    position: 2,
    root: VIEN_ROOT,
  };
  const CATALOGUE = [
    item('FIN-1', FINE),
    item('VIE-1', { ...VIEN_ROOT, root: VIEN_ROOT }),
    item('XXX-1', null),
  ];
  const LINES = [
    { sku: 'FIN-1', productName: 'Kouign', quantities: [90, 0, 0] },
    { sku: 'VIE-1', productName: 'Croissant', quantities: [10, 0, 0] },
  ];

  it('une sous-catégorie tombe dans le rayon de sa racine, sans intertitre par défaut', () => {
    const rayons = forecastRayons(view(LINES), CATALOGUE);

    expect(rayons.map((rayon) => rayon.label)).toEqual(['Viennoiserie']);
    expect(rayons[0]?.lines.map((line) => line.sku)).toEqual(['FIN-1', 'VIE-1']);
    expect(rayons[0]?.intertitles.size).toBe(0);
  });

  it('le réglage posé range par sous-catégorie, la racine d’abord, avec son intertitre', () => {
    const rayons = forecastRayons({ ...view(LINES), showSubcategories: true }, CATALOGUE);

    expect(rayons[0]?.lines.map((line) => line.sku)).toEqual(['VIE-1', 'FIN-1']);
    expect([...(rayons[0]?.intertitles ?? [])]).toEqual([['FIN-1', 'Viennoiserie fine']]);
  });

  it('un article sans famille reste à part, réglage posé ou non', () => {
    const rayons = forecastRayons(
      {
        ...view([...LINES, { sku: 'XXX-1', productName: 'Retiré', quantities: [1, 0, 0] }]),
        showSubcategories: true,
      },
      CATALOGUE,
    );

    expect(rayons.map((rayon) => rayon.key)).toEqual(['fam_vien', '?']);
  });
});
