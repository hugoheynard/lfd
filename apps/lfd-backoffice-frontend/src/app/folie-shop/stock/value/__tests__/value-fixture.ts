import type {
  FolieShopArticleLabelView,
  FolieShopStockFlowView,
  StaffPermission,
} from '@lfd/backoffice-contracts';

export const VALUE_READ: readonly StaffPermission[] = [
  'folie_shop_stock:read',
  'folie_shop_stock_value:read',
];

export const TEE: FolieShopArticleLabelView = {
  productId: 'prd_tee',
  productName: { fr: 'T-shirt Folie' },
  sizeCode: 'M',
  colourName: { fr: 'Noir' },
};

/** 10 pièces à 10 €, 5 reçues, 3 vendues, 1 perdue, 5 € de frais tardifs : 11 pièces, 115 €. */
export const FLOW: FolieShopStockFlowView = {
  opening: { pieces: 10, valueMillicents: '10000000' },
  entries: { pieces: 5, valueMillicents: '5000000' },
  exits: { pieces: -3, valueMillicents: '-3000000' },
  losses: { pieces: -1, valueMillicents: '-1000000' },
  revaluationsMillicents: '500000',
  closing: { pieces: 11, valueMillicents: '11500000' },
  variationMillicents: '1500000',
  costVariancesMillicents: '250000',
};

export const MARCH = { from: '2025-03-01', to: '2025-03-31' };
