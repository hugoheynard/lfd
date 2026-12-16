import type { FolieShopSourceDocumentView, StaffPermission } from '@lfd/backoffice-contracts';

interface DocumentScreen {
  readonly word: string;
  readonly path: string;
  /** Le droit de sa route : sans lui, le garde renverrait ailleurs. */
  readonly permission: StaffPermission;
  /** L'écran qui le montre à qui n'a que la valeur du stock. */
  readonly valuePath?: string;
}

const VALUE_READ: StaffPermission = 'folie_shop_stock_value:read';

const SCREENS: Readonly<Record<FolieShopSourceDocumentView['kind'], DocumentScreen>> = {
  receipt: {
    word: 'Réception',
    path: '/folie-shop/stock/receptions',
    permission: 'folie_shop_stock:read',
  },
  transfer: {
    word: 'Transfert',
    path: '/folie-shop/stock/transferts',
    permission: 'folie_shop_stock:read',
  },
  count: {
    word: 'Inventaire',
    path: '/folie-shop/stock/inventaires',
    permission: 'folie_shop_stock:read',
    valuePath: '/folie-shop/stock/approbations/inventaires',
  },
  write_off: {
    word: 'Perte',
    path: '/folie-shop/stock/pertes',
    permission: 'folie_shop_stock:read',
    valuePath: '/folie-shop/stock/approbations/pertes',
  },
  shipment: {
    word: 'Conteneur',
    path: '/folie-shop/achats/conteneurs',
    permission: 'folie_shop_purchasing:read',
  },
  supplier_invoice: {
    word: 'Facture',
    path: '/folie-shop/achats/factures',
    permission: 'folie_shop_stock_value:read',
  },
  supplier_return: {
    word: 'Retour',
    path: '/folie-shop/achats/retours',
    permission: 'folie_shop_purchasing:read',
  },
};

/** « Conteneur CT-12 », et l'écran où il s'ouvre ; `link` à `null` : aucun que cette personne puisse lire. */
export function documentScreen(
  { kind, id, reference }: FolieShopSourceDocumentView,
  can: (permission: StaffPermission) => boolean,
): {
  readonly label: string;
  readonly link: readonly [string, string] | null;
} {
  const { word, path, permission, valuePath } = SCREENS[kind];
  const label = `${word} ${reference}`;
  if (can(permission)) {
    return { label, link: [path, id] };
  }
  return { label, link: valuePath !== undefined && can(VALUE_READ) ? [valuePath, id] : null };
}
