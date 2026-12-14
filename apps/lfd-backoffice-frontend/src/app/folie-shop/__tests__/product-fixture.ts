import type {
  FolieShopProductView,
  FolieShopSizeChartView,
  FolieShopVariantView,
} from '@lfd/backoffice-contracts';

/** Une déclinaison de t-shirt, active, sans prix ni colis à elle. */
export function variantView(overrides: Partial<FolieShopVariantView> = {}): FolieShopVariantView {
  return {
    id: 'v_m_noir',
    sku: 'FS-K7M3QT-M-01',
    sizeId: 's_m',
    colourId: 'c_noir',
    formatId: null,
    priceCents: 2490,
    status: 'active',
    parcel: null,
    effectiveParcel: null,
    gtin: null,
    supplierReference: null,
    lowestPriceCents30d: null,
    ...overrides,
  };
}

/** Un t-shirt en brouillon : grille XS → L, deux couleurs, une déclinaison. */
export function productView(overrides: Partial<FolieShopProductView> = {}): FolieShopProductView {
  return {
    id: 'p_tshirt',
    code: 'FS-K7M3QT',
    name: { fr: 'T-shirt Folie' },
    categoryId: 'cat_tshirts',
    categoryName: { fr: 'T-shirts' },
    status: 'draft',
    productionReference: null,
    axes: { sizeChartId: 'sc_adult', colourIds: ['c_noir', 'c_blanc'], formats: [] },
    defaultVariantId: 'v_m_noir',
    variants: [variantView()],
    garment: { composition: null, careInstructions: [], traceability: null },
    fitting: { fit: null, model: null },
    media: { gallery: [], colours: [] },
    slug: null,
    formerSlugs: [],
    seo: { title: null, description: null },
    publicationGaps: [],
    ...overrides,
  };
}

/** La grille adulte, la taille XS retirée. */
export function sizeChartView(): FolieShopSizeChartView {
  const size = (id: string, code: string, retired = false) => ({
    id,
    code,
    label: null,
    retired,
    measurements: [],
  });
  return {
    id: 'sc_adult',
    name: { fr: 'Adulte' },
    status: 'active',
    sizes: [size('s_xs', 'XS', true), size('s_s', 'S'), size('s_m', 'M'), size('s_l', 'L')],
  };
}
