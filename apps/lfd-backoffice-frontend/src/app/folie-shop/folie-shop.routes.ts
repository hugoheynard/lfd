import { type Routes } from '@angular/router';

import { permissionGuard } from '../auth/permission.guard';

const CATALOGUE_READ = permissionGuard('folie_shop_catalogue:read');
const STOCK_READ = permissionGuard('folie_shop_stock:read');
const STOCK_WRITE = permissionGuard('folie_shop_stock:write');
const STOCK_VALUE_READ = permissionGuard('folie_shop_stock_value:read');
const PURCHASING_READ = permissionGuard('folie_shop_purchasing:read');
const PURCHASING_WRITE = permissionGuard('folie_shop_purchasing:write');

/**
 * Les routes de l'espace **Folie Shop** — la seconde application, textile et
 * goodies (`documentation/folie-shop/plan-catalogue.md`, § 8.0). Un espace de
 * premier niveau et non une rubrique du référentiel du café : aucun écran du
 * PIM n'y est repris.
 *
 * Chaque écran porte le droit que les routes serveur opposent
 * (`@AdminSurface("folie_shop_catalogue")`, `folie_shop_stock` pour le stock,
 * `folie_shop_purchasing` pour les achats) ; les gestes demandent `:write`, que
 * l'écran lit pour les proposer. Toutes les vues sont paresseuses, et ce fichier aussi : `app.routes.ts` le charge par `loadChildren`, pour que
 * l'espace ne pèse rien dans le chargement initial du back-office.
 */
export const folieShopRoutes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'produits' },
  {
    path: 'produits',
    canActivate: [CATALOGUE_READ],
    title: 'Produits — Folie Shop',
    loadComponent: () => import('./products-page/products-page').then((m) => m.ProductsPage),
  },
  {
    path: 'produits/:id',
    canActivate: [CATALOGUE_READ],
    title: 'Produit — Folie Shop',
    loadComponent: () => import('./product-page/product-page').then((m) => m.ProductPage),
  },
  {
    path: 'collections',
    canActivate: [CATALOGUE_READ],
    title: 'Collections — Folie Shop',
    loadComponent: () =>
      import('./collections-page/collections-page').then((m) => m.CollectionsPage),
  },
  {
    path: 'collections/:id',
    canActivate: [CATALOGUE_READ],
    title: 'Collection — Folie Shop',
    loadComponent: () => import('./collection-page/collection-page').then((m) => m.CollectionPage),
  },
  {
    path: 'categories',
    canActivate: [CATALOGUE_READ],
    title: 'Catégories — Folie Shop',
    loadComponent: () => import('./categories-page/categories-page').then((m) => m.CategoriesPage),
  },
  {
    path: 'categories/:id',
    canActivate: [CATALOGUE_READ],
    title: 'Catégorie — Folie Shop',
    loadComponent: () => import('./category-page/category-page').then((m) => m.CategoryPage),
  },
  {
    path: 'tailles',
    canActivate: [CATALOGUE_READ],
    title: 'Grilles de tailles — Folie Shop',
    loadComponent: () =>
      import('./size-charts-page/size-charts-page').then((m) => m.SizeChartsPage),
  },
  {
    path: 'tailles/:id',
    canActivate: [CATALOGUE_READ],
    title: 'Grille de tailles — Folie Shop',
    loadComponent: () => import('./size-chart-page/size-chart-page').then((m) => m.SizeChartPage),
  },
  {
    path: 'couleurs',
    canActivate: [CATALOGUE_READ],
    title: 'Couleurs — Folie Shop',
    loadComponent: () => import('./colours-page/colours-page').then((m) => m.ColoursPage),
  },
  {
    path: 'couleurs/:id',
    canActivate: [CATALOGUE_READ],
    title: 'Couleur — Folie Shop',
    loadComponent: () => import('./colour-page/colour-page').then((m) => m.ColourPage),
  },
  // LE STOCK (`documentation/folie-shop/plan-stock.md`, S11). Ses vues
  // ont des chemins dont aucun n'est préfixe d'un autre : les onglets
  // (`stock-tabs`) n'en allument ainsi qu'un.
  { path: 'stock', pathMatch: 'full', redirectTo: 'stock/articles' },
  {
    path: 'stock/articles',
    canActivate: [STOCK_READ],
    title: 'Stock — Folie Shop',
    loadComponent: () => import('./stock/stock-page/stock-page').then((m) => m.StockPage),
  },
  {
    path: 'stock/articles/:sku',
    canActivate: [STOCK_READ],
    title: 'Stock d’un article — Folie Shop',
    loadComponent: () =>
      import('./stock/item-stock-page/item-stock-page').then((m) => m.ItemStockPage),
  },
  {
    path: 'stock/receptions',
    canActivate: [STOCK_READ],
    title: 'Réceptions — Folie Shop',
    loadComponent: () =>
      import('./stock/receiving/receipts-page/receipts-page').then((m) => m.ReceiptsPage),
  },
  {
    path: 'stock/receptions/:id',
    canActivate: [STOCK_READ],
    title: 'Réception — Folie Shop',
    loadComponent: () =>
      import('./stock/receiving/receipt-page/receipt-page').then((m) => m.ReceiptPage),
  },
  {
    path: 'stock/transferts',
    canActivate: [STOCK_READ],
    title: 'Transferts — Folie Shop',
    loadComponent: () =>
      import('./stock/transfers/transfers-page/transfers-page').then((m) => m.TransfersPage),
  },
  {
    path: 'stock/transferts/:id',
    canActivate: [STOCK_READ],
    title: 'Transfert — Folie Shop',
    loadComponent: () =>
      import('./stock/transfers/transfer-page/transfer-page').then((m) => m.TransferPage),
  },
  {
    path: 'stock/web',
    canActivate: [STOCK_READ],
    title: 'Stock du web — Folie Shop',
    loadComponent: () =>
      import('./stock/allocation/allocation-page/allocation-page').then((m) => m.AllocationPage),
  },
  {
    path: 'stock/rangement',
    canActivate: [STOCK_READ],
    title: 'Rangement — Folie Shop',
    loadComponent: () =>
      import('./stock/bin-moves/bin-moves-page/bin-moves-page').then((m) => m.BinMovesPage),
  },
  {
    path: 'stock/emplacements',
    canActivate: [STOCK_READ],
    title: 'Emplacements — Folie Shop',
    loadComponent: () =>
      import('./stock/stock-locations-page/stock-locations-page').then((m) => m.StockLocationsPage),
  },
  {
    path: 'stock/emplacements/:id',
    canActivate: [STOCK_READ],
    title: 'Emplacement — Folie Shop',
    loadComponent: () =>
      import('./stock/stock-location-page/stock-location-page').then((m) => m.StockLocationPage),
  },
  {
    path: 'stock/a-surveiller',
    canActivate: [STOCK_READ],
    title: 'Stock à surveiller — Folie Shop',
    loadComponent: () =>
      import('./stock/stock-watch-page/stock-watch-page').then((m) => m.StockWatchPage),
  },
  {
    path: 'stock/etiquettes',
    canActivate: [STOCK_READ],
    title: 'Étiquettes — Folie Shop',
    loadComponent: () => import('./stock/labels/labels-page/labels-page').then((m) => m.LabelsPage),
  },
  {
    path: 'stock/reassort',
    canActivate: [STOCK_READ],
    title: 'Réassort — Folie Shop',
    loadComponent: () =>
      import('./stock/replenishment/replenishment-page/replenishment-page').then(
        (m) => m.ReplenishmentPage,
      ),
  },
  {
    path: 'stock/seuils',
    canActivate: [STOCK_READ],
    title: 'Seuils de réassort — Folie Shop',
    loadComponent: () =>
      import('./stock/replenishment/replenishment-rules-page/replenishment-rules-page').then(
        (m) => m.ReplenishmentRulesPage,
      ),
  },
  {
    path: 'stock/a-compter',
    canActivate: [STOCK_READ],
    title: 'Compter aujourd’hui — Folie Shop',
    loadComponent: () =>
      import('./stock/cycle-count/cycle-count-page/cycle-count-page').then((m) => m.CycleCountPage),
  },
  // CE QUE LE STOCK OUVRE À LA BOUTIQUE EN LIGNE (§ 7.2 à § 7.4). Elle n'est pas
  // encore branchée : chaque écran le dit.
  {
    path: 'stock/boutiques-en-ligne',
    canActivate: [STOCK_READ],
    title: 'Boutiques et vente en ligne — Folie Shop',
    loadComponent: () =>
      import('./stock/online/web-sources-page/web-sources-page').then((m) => m.WebSourcesPage),
  },
  {
    path: 'stock/precommandes',
    canActivate: [STOCK_READ],
    title: 'Précommandes — Folie Shop',
    loadComponent: () =>
      import('./stock/online/preorders-page/preorders-page').then((m) => m.PreordersPage),
  },
  {
    path: 'stock/retours-clients',
    canActivate: [STOCK_READ],
    title: 'Retours clients — Folie Shop',
    loadComponent: () =>
      import('./stock/customer-returns/customer-returns-page/customer-returns-page').then(
        (m) => m.CustomerReturnsPage,
      ),
  },
  {
    path: 'stock/retours-clients/nouveau',
    canActivate: [STOCK_WRITE],
    title: 'Enregistrer un retour client — Folie Shop',
    loadComponent: () =>
      import('./stock/customer-returns/record-return-page/record-return-page').then(
        (m) => m.RecordReturnPage,
      ),
  },
  {
    path: 'stock/retours-clients/:id',
    canActivate: [STOCK_READ],
    title: 'Retour client — Folie Shop',
    loadComponent: () =>
      import('./stock/customer-returns/customer-return-page/customer-return-page').then(
        (m) => m.CustomerReturnPage,
      ),
  },
  {
    path: 'stock/kits',
    canActivate: [STOCK_READ],
    title: 'Recettes des kits — Folie Shop',
    loadComponent: () =>
      import('./stock/kits/kit-recipes-page/kit-recipes-page').then((m) => m.KitRecipesPage),
  },
  {
    path: 'stock/kits/nouvelle',
    canActivate: [STOCK_WRITE],
    title: 'Déclarer une recette — Folie Shop',
    loadComponent: () =>
      import('./stock/kits/declare-recipe-page/declare-recipe-page').then(
        (m) => m.DeclareRecipePage,
      ),
  },
  {
    path: 'stock/kits/:id',
    canActivate: [STOCK_READ],
    title: 'Recette d’un kit — Folie Shop',
    loadComponent: () =>
      import('./stock/kits/kit-recipe-page/kit-recipe-page').then((m) => m.KitRecipePage),
  },
  {
    path: 'stock/assemblages',
    canActivate: [STOCK_READ],
    title: 'Kits assemblés — Folie Shop',
    loadComponent: () =>
      import('./stock/kits/kit-orders-page/kit-orders-page').then((m) => m.KitOrdersPage),
  },
  {
    path: 'stock/assemblages/nouveau',
    canActivate: [STOCK_WRITE],
    title: 'Assembler des kits — Folie Shop',
    loadComponent: () =>
      import('./stock/kits/record-kit-order-page/record-kit-order-page').then(
        (m) => m.RecordKitOrderPage,
      ),
  },
  {
    path: 'stock/assemblages/:id',
    canActivate: [STOCK_READ],
    title: 'Assemblage — Folie Shop',
    loadComponent: () =>
      import('./stock/kits/kit-order-page/kit-order-page').then((m) => m.KitOrderPage),
  },
  {
    path: 'stock/inventaires',
    canActivate: [STOCK_READ],
    title: 'Inventaires — Folie Shop',
    loadComponent: () => import('./stock/counts/counts-page/counts-page').then((m) => m.CountsPage),
  },
  {
    path: 'stock/inventaires/:id',
    canActivate: [STOCK_READ],
    title: 'Inventaire — Folie Shop',
    loadComponent: () => import('./stock/counts/count-page/count-page').then((m) => m.CountPage),
  },
  {
    path: 'stock/pertes',
    canActivate: [STOCK_READ],
    title: 'Pertes — Folie Shop',
    loadComponent: () =>
      import('./stock/write-offs/write-offs-page/write-offs-page').then((m) => m.WriteOffsPage),
  },
  {
    path: 'stock/pertes/nouvelle',
    canActivate: [STOCK_WRITE],
    title: 'Déclarer une perte — Folie Shop',
    loadComponent: () =>
      import('./stock/write-offs/declare-write-off-page/declare-write-off-page').then(
        (m) => m.DeclareWriteOffPage,
      ),
  },
  {
    path: 'stock/pertes/:id',
    canActivate: [STOCK_READ],
    title: 'Perte — Folie Shop',
    loadComponent: () =>
      import('./stock/write-offs/write-off-page/write-off-page').then((m) => m.WriteOffPage),
  },
  {
    path: 'stock/ventes',
    canActivate: [STOCK_READ],
    title: 'Ventes des boutiques — Folie Shop',
    loadComponent: () =>
      import('./stock/shop-sales/shop-sales-page/shop-sales-page').then((m) => m.ShopSalesPage),
  },
  {
    path: 'stock/ventes/nouvelles',
    canActivate: [STOCK_WRITE],
    title: 'Saisir des ventes — Folie Shop',
    loadComponent: () =>
      import('./stock/shop-sales/record-sales-page/record-sales-page').then(
        (m) => m.RecordSalesPage,
      ),
  },
  {
    path: 'stock/ventes/:id',
    canActivate: [STOCK_READ],
    title: 'Ventes d’un jour — Folie Shop',
    loadComponent: () =>
      import('./stock/shop-sales/shop-sale-page/shop-sale-page').then((m) => m.ShopSalePage),
  },
  {
    path: 'stock/ecarts',
    canActivate: [STOCK_READ],
    title: 'Écarts ouverts — Folie Shop',
    loadComponent: () =>
      import('./stock/discrepancies/discrepancies-page/discrepancies-page').then(
        (m) => m.DiscrepanciesPage,
      ),
  },
  // Des montants : la valeur du stock, la liste d'attente et son seuil sont sous leur droit à eux.
  {
    path: 'stock/valeur',
    canActivate: [STOCK_VALUE_READ],
    title: 'Valeur du stock — Folie Shop',
    loadComponent: () =>
      import('./stock/value/stock-value-page/stock-value-page').then((m) => m.StockValuePage),
  },
  {
    path: 'stock/periode',
    canActivate: [STOCK_VALUE_READ],
    title: 'Valeur sur une période — Folie Shop',
    loadComponent: () =>
      import('./stock/value/stock-period-page/stock-period-page').then((m) => m.StockPeriodPage),
  },
  {
    path: 'stock/approbations',
    canActivate: [STOCK_VALUE_READ],
    title: 'Approbations — Folie Shop',
    loadComponent: () =>
      import('./stock/approvals/approvals-page/approvals-page').then((m) => m.ApprovalsPage),
  },
  {
    path: 'stock/approbations/:kind/:id',
    canActivate: [STOCK_VALUE_READ],
    title: 'Approbation — Folie Shop',
    loadComponent: () =>
      import('./stock/approvals/approval-page/approval-page').then((m) => m.ApprovalPage),
  },
  // LES ACHATS (`documentation/folie-shop/plan-stock.md`, § 4, S11). Les prix, les
  // frais et la valeur d'un retour n'ont pas de route : leurs cartes ne se
  // montent, et n'appellent, que sous `folie_shop_stock_value`. Une facture, elle,
  // ne montre que des montants : ses routes sont sous ce droit.
  { path: 'achats', pathMatch: 'full', redirectTo: 'achats/commandes' },
  {
    path: 'achats/commandes',
    canActivate: [PURCHASING_READ],
    title: 'Commandes fournisseur — Folie Shop',
    loadComponent: () =>
      import('./purchasing/purchase-orders-page/purchase-orders-page').then(
        (m) => m.PurchaseOrdersPage,
      ),
  },
  {
    path: 'achats/commandes/:id',
    canActivate: [PURCHASING_READ],
    title: 'Commande fournisseur — Folie Shop',
    loadComponent: () =>
      import('./purchasing/purchase-order-page/purchase-order-page').then(
        (m) => m.PurchaseOrderPage,
      ),
  },
  {
    path: 'achats/conteneurs',
    canActivate: [PURCHASING_READ],
    title: 'Conteneurs — Folie Shop',
    loadComponent: () =>
      import('./purchasing/shipments-page/shipments-page').then((m) => m.ShipmentsPage),
  },
  {
    path: 'achats/conteneurs/:id',
    canActivate: [PURCHASING_READ],
    title: 'Conteneur — Folie Shop',
    loadComponent: () =>
      import('./purchasing/shipment-page/shipment-page').then((m) => m.ShipmentPage),
  },
  {
    path: 'achats/conteneurs/:id/liste-de-colisage',
    canActivate: [PURCHASING_WRITE],
    title: 'Liste de colisage — Folie Shop',
    loadComponent: () =>
      import('./purchasing/packing-list-import-page/packing-list-import-page').then(
        (m) => m.PackingListImportPage,
      ),
  },
  {
    path: 'achats/factures',
    canActivate: [STOCK_VALUE_READ],
    title: 'Factures fournisseur — Folie Shop',
    loadComponent: () =>
      import('./purchasing/invoices/supplier-invoices-page/supplier-invoices-page').then(
        (m) => m.SupplierInvoicesPage,
      ),
  },
  {
    path: 'achats/factures/:id',
    canActivate: [STOCK_VALUE_READ],
    title: 'Facture fournisseur — Folie Shop',
    loadComponent: () =>
      import('./purchasing/invoices/supplier-invoice-page/supplier-invoice-page').then(
        (m) => m.SupplierInvoicePage,
      ),
  },
  {
    path: 'achats/retours',
    canActivate: [PURCHASING_READ],
    title: 'Retours au fournisseur — Folie Shop',
    loadComponent: () =>
      import('./purchasing/returns/supplier-returns-page/supplier-returns-page').then(
        (m) => m.SupplierReturnsPage,
      ),
  },
  {
    path: 'achats/retours/:id',
    canActivate: [PURCHASING_READ],
    title: 'Retour au fournisseur — Folie Shop',
    loadComponent: () =>
      import('./purchasing/returns/supplier-return-page/supplier-return-page').then(
        (m) => m.SupplierReturnPage,
      ),
  },
  {
    path: 'achats/fournisseurs',
    canActivate: [PURCHASING_READ],
    title: 'Fournisseurs — Folie Shop',
    loadComponent: () =>
      import('./purchasing/suppliers-page/suppliers-page').then((m) => m.SuppliersPage),
  },
  {
    path: 'achats/fournisseurs/:id',
    canActivate: [PURCHASING_READ],
    title: 'Fournisseur — Folie Shop',
    loadComponent: () =>
      import('./purchasing/supplier-page/supplier-page').then((m) => m.SupplierPage),
  },
  // PLANIFIER (§ 10.3, § 10.3 bis). Le budget ne montre que des montants, et lit la
  // liste des saisons, qui est aux achats : il demande les deux droits.
  {
    path: 'achats/propositions',
    canActivate: [PURCHASING_READ],
    title: 'Propositions de commande — Folie Shop',
    loadComponent: () =>
      import('./purchasing/planning/proposals-page/proposals-page').then((m) => m.ProposalsPage),
  },
  {
    path: 'achats/saisons',
    canActivate: [PURCHASING_READ],
    title: 'Saisons — Folie Shop',
    loadComponent: () =>
      import('./purchasing/planning/seasons-page/seasons-page').then((m) => m.SeasonsPage),
  },
  {
    path: 'achats/saisons/:id',
    canActivate: [PURCHASING_READ],
    title: 'Saison — Folie Shop',
    loadComponent: () =>
      import('./purchasing/planning/season-page/season-page').then((m) => m.SeasonPage),
  },
  {
    path: 'achats/budget',
    canActivate: [STOCK_VALUE_READ, PURCHASING_READ],
    title: 'Budget d’achat — Folie Shop',
    loadComponent: () =>
      import('./purchasing/planning/season-budget-page/season-budget-page').then(
        (m) => m.SeasonBudgetPage,
      ),
  },
  {
    path: 'achats/previsions',
    canActivate: [PURCHASING_READ],
    title: 'Prévisions de vente — Folie Shop',
    loadComponent: () =>
      import('./purchasing/planning/forecasts-page/forecasts-page').then((m) => m.ForecastsPage),
  },
  {
    path: 'achats/reglages',
    canActivate: [PURCHASING_READ],
    title: 'Réglages des achats — Folie Shop',
    loadComponent: () =>
      import('./purchasing/planning/planning-settings-page/planning-settings-page').then(
        (m) => m.PlanningSettingsPage,
      ),
  },
];
