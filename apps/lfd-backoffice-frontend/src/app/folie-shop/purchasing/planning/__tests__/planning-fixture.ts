import type {
  FolieShopArticleForecastView,
  FolieShopOrderBudgetView,
  FolieShopPlannedProductView,
  FolieShopProductSellThroughView,
  FolieShopProposedOrderView,
  FolieShopSeasonBudgetView,
  FolieShopSeasonSummaryView,
  FolieShopSeasonView,
  StaffPermission,
} from '@lfd/backoffice-contracts';

import { READ, TSHIRT, WRITE } from '../../__tests__/purchasing-fixture';

export const READ_CATALOGUE: readonly StaffPermission[] = [...READ, 'folie_shop_catalogue:read'];
export const WRITE_CATALOGUE: readonly StaffPermission[] = [...WRITE, 'folie_shop_catalogue:read'];
export const READ_VALUE: readonly StaffPermission[] = [...READ, 'folie_shop_stock_value:read'];
export const WRITE_VALUE: readonly StaffPermission[] = [
  ...READ_CATALOGUE,
  'folie_shop_stock_value:read',
  'folie_shop_stock_value:write',
];

const DETAILS = {
  id: 'sea_1',
  code: 'PE27',
  buyingFrom: '2026-09-01',
  buyingTo: '2027-02-28',
  salesFrom: '2027-03-01',
  salesTo: '2027-08-31',
  status: 'active',
} as const;

export const SEASON_ROW: FolieShopSeasonSummaryView = { ...DETAILS, productCount: 1 };

export const SEASON: FolieShopSeasonView = {
  ...DETAILS,
  products: [
    {
      productId: 'prd_1',
      productName: { fr: 'T-shirt Folie' },
      categoryId: 'cat_mugs',
      carryOver: false,
      targetPieces: 300,
      referenceProductIds: ['prd_old'],
    },
  ],
};

/** Réparti entre deux tailles, une sans part. */
export const PLANNED: FolieShopPlannedProductView = {
  productId: 'prd_1',
  productName: { fr: 'T-shirt Folie' },
  categoryId: 'cat_mugs',
  carryOver: false,
  targetPieces: 300,
  referenceProductIds: ['prd_old'],
  curve: {
    source: 'entered',
    observedPieces: null,
    weights: [
      { sizeCode: 'S', weight: 1 },
      { sizeCode: 'M', weight: 2 },
    ],
  },
  sizesWithoutWeight: ['XL'],
  referenceEstimate: { from: '2026-03-01', to: '2026-08-31', pieces: 240 },
  missing: null,
  lines: [
    {
      sku: 'FS-A-S',
      sizeCode: 'S',
      planned: 100,
      sold: 0,
      need: 60,
      available: 10,
      incoming: 30,
      drafted: 0,
    },
    {
      sku: 'FS-A-M',
      sizeCode: 'M',
      planned: 200,
      sold: 0,
      need: 200,
      available: 0,
      incoming: 0,
      drafted: 0,
    },
  ],
};

/** Deux articles au besoin, un troisième qui vient avec l'assortiment. */
export const PROPOSED: FolieShopProposedOrderView = {
  supplier: { id: 'sup_1', name: 'Atelier Ningbo', leadDays: 75 },
  warehouse: { id: 'loc_w', name: 'Entrepôt de Lyon' },
  packs: [{ packId: 'pack_1', reference: 'TS-12', packCount: 3, pieces: 36 }],
  loose: [{ sku: 'FS-CAP', pieces: 5 }],
  lines: [
    {
      sku: 'FS-A-M',
      article: TSHIRT,
      need: 20,
      orderedPieces: 24,
      roundingPieces: 4,
      basis: {
        kind: 'permanent',
        piecesPerWeek: 2.5,
        observedWeeks: 2,
        leadDays: 75,
        coverageWeeks: 8,
        seasonality: 1,
        demand: 47,
        available: 27,
        incoming: 0,
        drafted: 0,
      },
      reliability: { level: 'weak', weeks: 2, note: '2 semaines de ventes seulement.' },
    },
    {
      sku: 'FS-A-S',
      article: TSHIRT,
      need: 0,
      orderedPieces: 12,
      roundingPieces: 12,
      basis: null,
      reliability: null,
    },
    {
      sku: 'FS-CAP',
      article: null,
      need: 5,
      orderedPieces: 5,
      roundingPieces: 0,
      basis: { kind: 'season', planned: 5, sold: 0, available: 0, incoming: 0, drafted: 0 },
      reliability: null,
    },
  ],
};

export const BUDGET: FolieShopSeasonBudgetView = {
  seasonId: 'sea_1',
  code: 'PE27',
  rates: [{ currencyCode: 'USD', perEuro: '1.0832' }],
  categories: [
    {
      categoryId: 'cat_mugs',
      categoryName: { fr: 'Mugs' },
      budgetCents: 100_000,
      engagedCents: 120_000,
      receivedCents: 5_000,
      remainingCents: -25_000,
      missingRates: ['JPY'],
    },
    {
      categoryId: null,
      categoryName: null,
      budgetCents: null,
      engagedCents: 1_250,
      receivedCents: 0,
      remainingCents: null,
      missingRates: [],
    },
  ],
  totals: {
    budgetCents: 100_000,
    engagedCents: 121_250,
    receivedCents: 5_000,
    remainingCents: -25_000,
    missingRates: ['JPY'],
  },
};

/** Un dépassement chiffré, et un montant en yens qu'on ne sait pas convertir. */
export const ORDER_BUDGET: FolieShopOrderBudgetView = {
  orderId: 'po_1',
  reference: 'PO-TEST-0001',
  season: { id: 'sea_1', code: 'PE27' },
  unpricedLines: 0,
  categories: [
    {
      categoryId: 'cat_mugs',
      categoryName: { fr: 'Mugs' },
      budgetCents: 100_000,
      engagedCents: 90_000,
      receivedCents: 5_000,
      uncounted: [],
      orderCents: 17_345,
      verdict: 'exceeded',
      overrunCents: 12_345,
    },
    {
      categoryId: 'cat_caps',
      categoryName: { fr: 'Casquettes' },
      budgetCents: 50_000,
      engagedCents: 0,
      receivedCents: 0,
      uncounted: [{ currencyCode: 'JPY', amountMinor: 12_000 }],
      orderCents: 0,
      verdict: 'unknown',
      overrunCents: null,
    },
    {
      categoryId: 'cat_bags',
      categoryName: { fr: 'Sacs' },
      budgetCents: 50_000,
      engagedCents: 0,
      receivedCents: 0,
      uncounted: [],
      orderCents: 1_000,
      verdict: 'within',
      overrunCents: 0,
    },
  ],
  acceptanceNeeded: true,
  acceptance: null,
};

const WEEK = { monday: '2027-03-01', label: '2027-W09' };

/** La taille M a vendu plus que reçu : du stock d'avant la saison. */
export const SOLD: FolieShopProductSellThroughView = {
  productId: 'prd_1',
  productName: { fr: 'T-shirt Folie' },
  categoryId: 'cat_mugs',
  carryOver: false,
  sold: 463,
  received: 1_000,
  permille: 463,
  weeks: [{ ...WEEK, sold: 463, soldToDate: 463, receivedToDate: 1_000, permille: 463 }],
  sizes: [
    {
      sizeCode: 'S',
      sold: 351,
      received: 900,
      permille: 390,
      weeks: [{ ...WEEK, sold: 351, soldToDate: 351, receivedToDate: 900, permille: 390 }],
    },
    {
      sizeCode: 'M',
      sold: 112,
      received: 100,
      permille: 1_120,
      weeks: [{ ...WEEK, sold: 112, soldToDate: 112, receivedToDate: 100, permille: 1_120 }],
    },
  ],
};

/** Deux semaines de ventes en boutique ; en ligne, rien d'observé. */
export const FORECAST: FolieShopArticleForecastView = {
  sku: 'FS-A-M',
  article: TSHIRT,
  categoryId: 'cat_mugs',
  piecesPerWeek: 2.5,
  reliability: { level: 'weak', weeks: 2, note: '2 semaines de ventes seulement.' },
  seasonalityLearned: false,
  locations: [
    {
      locationId: 'loc_s',
      locationName: 'Boutique Val',
      locationKind: 'shop',
      available: 9,
      velocities: [
        { window: 4, weeks: 2, pieces: 5, piecesPerWeek: 2.5 },
        { window: 12, weeks: 2, pieces: 5, piecesPerWeek: 2.5 },
        { window: 52, weeks: 2, pieces: 5, piecesPerWeek: 2.5 },
      ],
      referenceWindow: 52,
      coverageWeeks: 3.6,
      reliability: { level: 'weak', weeks: 2, note: '2 semaines de ventes seulement.' },
    },
    {
      locationId: 'loc_o',
      locationName: 'En ligne',
      locationKind: 'online',
      available: 4,
      velocities: [
        { window: 4, weeks: 0, pieces: 0, piecesPerWeek: null },
        { window: 12, weeks: 0, pieces: 0, piecesPerWeek: null },
        { window: 52, weeks: 0, pieces: 0, piecesPerWeek: null },
      ],
      referenceWindow: 52,
      coverageWeeks: null,
      reliability: {
        level: 'none',
        weeks: 0,
        note: 'Aucune semaine de ventes : pas de prévision.',
      },
    },
  ],
};

/** Le début : aucune vente nulle part. */
export const UNSOLD: FolieShopArticleForecastView = {
  ...FORECAST,
  piecesPerWeek: null,
  reliability: { level: 'none', weeks: 0, note: 'Aucune semaine de ventes : pas de prévision.' },
  locations: [],
};
