import type { FolieShopVocabulariesView } from '@lfd/backoffice-contracts';

import { sizeChartView } from './product-fixture';

/** Les vocabulaires d'un petit catalogue : une grille, une couleur, une catégorie, la fiche textile. */
export function vocabulariesView(): FolieShopVocabulariesView {
  return {
    sizeCharts: [sizeChartView()],
    colours: [{ id: 'c_noir', name: { fr: 'Noir' }, hex: '#000000', status: 'active' }],
    categories: [
      {
        id: 'cat_mugs',
        name: { fr: 'Mugs' },
        parentId: null,
        slug: 'mugs',
        formerSlugs: [],
        rank: 0,
        template: { requiredAxes: [], requiresComposition: false, defaultParcel: null },
        seo: { title: null, description: null },
        status: 'active',
        children: [],
      },
    ],
    garment: {
      fibres: [
        { code: 'cotton', label: 'Coton' },
        { code: 'polyester', label: 'Polyester' },
      ],
      careFamilies: [
        { code: 'washing', label: 'Lavage' },
        { code: 'drying', label: 'Séchage' },
      ],
      careSymbols: [
        { code: 'wash_30', label: 'Lavage à 30 °C', family: 'washing' },
        { code: 'wash_40', label: 'Lavage à 40 °C', family: 'washing' },
        { code: 'no_tumble', label: 'Pas de sèche-linge', family: 'drying' },
      ],
      fits: [{ code: 'regular', label: 'Droite' }],
      countries: [
        { code: 'FR', label: 'France' },
        { code: 'PT', label: 'Portugal' },
      ],
      modelHeightCm: { min: 100, max: 230 },
    },
  };
}
