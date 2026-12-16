import type {
  FolieShopArticleLabelView,
  FolieShopCurrencyView,
  FolieShopPurchaseOrderView,
  FolieShopShipmentView,
  FolieShopSupplierPackView,
  FolieShopSupplierView,
  StaffPermission,
} from '@lfd/backoffice-contracts';

import { PermissionsStore } from '../../../auth/permissions.store';
import type { WarehousesRead } from '../data/purchasing-references.service';

export const READ: readonly StaffPermission[] = ['folie_shop_purchasing:read'];
export const WRITE: readonly StaffPermission[] = [...READ, 'folie_shop_purchasing:write'];

/** Les droits d'une spec : ceux-là, et aucun autre. */
export function grant(granted: readonly StaffPermission[]) {
  return {
    provide: PermissionsStore,
    useValue: { can: (permission: StaffPermission) => granted.includes(permission) },
  };
}

/** « T-shirt Folie, M, Noir ». */
export const TSHIRT: FolieShopArticleLabelView = {
  productId: 'prd_1',
  productName: { fr: 'T-shirt Folie' },
  sizeCode: 'M',
  colourName: { fr: 'Noir' },
};

export const CURRENCIES: readonly FolieShopCurrencyView[] = [
  { code: 'EUR', exponent: 2 },
  { code: 'JPY', exponent: 0 },
  { code: 'USD', exponent: 2 },
];

export const WAREHOUSES: WarehousesRead = {
  state: 'ready',
  warehouses: [{ id: 'loc_w', name: 'Entrepôt de Lyon' }],
};

export const SUPPLIER: FolieShopSupplierView = {
  id: 'sup_1',
  name: 'Atelier Ningbo',
  countryCode: 'CN',
  contact: null,
  currencyCode: 'USD',
  manufacturingLeadDays: 30,
  transitLeadDays: 45,
  status: 'active',
};

export const PACK: FolieShopSupplierPackView = {
  id: 'pack_1',
  supplierId: 'sup_1',
  reference: 'TS-12',
  barcode: null,
  status: 'active',
  lines: [
    { sku: 'FS-A-S', pieces: 4 },
    { sku: 'FS-A-M', pieces: 8 },
  ],
};

/** Une commande passée : une ligne en cartons à deux SKU, une ligne en pièces. */
export const ORDER: FolieShopPurchaseOrderView = {
  id: 'po_1',
  reference: 'PO-TEST-0001',
  supplierId: 'sup_1',
  supplierName: 'Atelier Ningbo',
  supplierReference: null,
  currencyCode: 'USD',
  destinationLocationId: 'loc_w',
  estimatedArrivalOn: '2020-03-01',
  status: 'placed',
  draftedAt: '2020-01-01T09:00:00.000Z',
  placedAt: '2020-01-02T09:00:00.000Z',
  seasonId: null,
  seasonCode: null,
  pieces: 170,
  lines: [
    {
      id: 'line_1',
      position: 1,
      packId: 'pack_1',
      packCount: 10,
      priced: true,
      items: [
        { id: 'item_s', sku: 'FS-A-S', pieces: 40, shipped: 25, received: 0, article: TSHIRT },
        { id: 'item_m', sku: 'FS-A-M', pieces: 80, shipped: 30, received: 12, article: TSHIRT },
      ],
    },
    {
      id: 'line_2',
      position: 2,
      packId: null,
      packCount: null,
      priced: true,
      items: [{ id: 'item_c', sku: 'FS-CAP', pieces: 50, shipped: 0, received: 0, article: null }],
    },
  ],
};

export const DRAFT: FolieShopPurchaseOrderView = { ...ORDER, status: 'draft', placedAt: null };

export const SHIPMENT: FolieShopShipmentView = {
  id: 'shp_1',
  reference: 'MSCU-1',
  carrier: 'MSC',
  destinationLocationId: 'loc_w',
  status: 'planned',
  departedOn: null,
  expectedArrivalOn: '2020-03-01',
  arrivedOn: null,
  pieces: 30,
  late: false,
  lines: [
    {
      orderItemId: 'item_m',
      orderId: 'po_1',
      orderReference: 'PO-TEST-0001',
      sku: 'FS-A-M',
      pieces: 30,
      article: TSHIRT,
    },
  ],
  packingLists: [],
};
