import type {
  AcceptFolieShopInvoiceGapPayload,
  AcceptFolieShopOrderBudgetPayload,
  AddFolieShopLandedCostPayload,
  AddFolieShopPackLinePayload,
  ChangeFolieShopEstimatedArrivalPayload,
  ChangeFolieShopExpectedArrivalPayload,
  ChangeFolieShopOrderSeasonPayload,
  ChangeFolieShopShipmentDestinationPayload,
  ChangeFolieShopShipmentDetailsPayload,
  ChangeFolieShopSupplierInvoiceDetailsPayload,
  ChangeFolieShopSupplierReferencePayload,
  CreditFolieShopSupplierReturnPayload,
  DeclareFolieShopSupplierPackPayload,
  DraftFolieShopPurchaseOrderPayload,
  DraftFolieShopPurchaseProposalPayload,
  DraftFolieShopSupplierInvoicePayload,
  DraftFolieShopSupplierReturnPayload,
  FolieShopCategoryPlanningView,
  FolieShopCreatedView,
  FolieShopCurrencyView,
  FolieShopDestinationWarehouseView,
  FolieShopDirectoryCategoriesView,
  FolieShopDirectoryProductsView,
  FolieShopForecastsView,
  FolieShopItemToShipView,
  FolieShopLandedCostsView,
  FolieShopOrderBudgetView,
  FolieShopPackingListPreviewView,
  FolieShopPackingListRequest,
  FolieShopPurchaseOrderPricingView,
  FolieShopPurchaseOrderSummaryView,
  FolieShopPurchaseOrderView,
  FolieShopPurchaseProposalView,
  FolieShopSalesPlanView,
  FolieShopSeasonBudgetView,
  FolieShopSeasonDetails,
  FolieShopSeasonSummaryView,
  FolieShopSeasonView,
  FolieShopSellThroughView,
  FolieShopShipmentSummaryView,
  FolieShopShipmentView,
  FolieShopSkuPieces,
  FolieShopSupplierDetails,
  FolieShopSupplierInvoiceSummaryView,
  FolieShopSupplierInvoiceView,
  FolieShopSupplierPackView,
  FolieShopSupplierReturnLineKey,
  FolieShopSupplierReturnSummaryView,
  FolieShopSupplierReturnValueView,
  FolieShopSupplierReturnView,
  FolieShopSupplierView,
  PlanFolieShopShipmentPayload,
  RecordFolieShopArrivalPayload,
  RecordFolieShopDeparturePayload,
  RefuseFolieShopSupplierReturnPayload,
  ReverseFolieShopLandedCostPayload,
  ReverseFolieShopSupplierInvoicePayload,
  SetFolieShopPlanRatePayload,
  SetFolieShopPurchaseCoveragePayload,
  SetFolieShopSeasonBudgetPayload,
  SetFolieShopSeasonProductPayload,
  SetFolieShopShipmentLinePayload,
  SetFolieShopSizeCurvePayload,
  SetFolieShopSupplierInvoiceLinePayload,
  SetFolieShopSupplierReturnLinePayload,
  SetFolieShopUnitPricePayload,
} from "@lfd/backoffice-contracts";

import {
  answer,
  payload,
  routesOf,
  serves,
  takes,
  type WireProofs,
} from "../../../platform/shared/http/__tests__/wire-proofs.js";
import type { AdminIncomingSupplyController } from "../incoming/http/admin-incoming-supply.controller.js";
import type { AdminLandedCostsController } from "../landed-cost/http/admin-landed-costs.controller.js";
import type {
  addLandedCostSchema,
  reverseLandedCostSchema,
} from "../landed-cost/http/landed-cost-payloads.js";
import type { AdminPackingListsController } from "../packing-list/http/admin-packing-lists.controller.js";
import type { packingListRequestSchema } from "../packing-list/http/packing-list-http.js";
import type { AdminSeasonBudgetsController } from "../planning/budget/http/admin-season-budgets.controller.js";
import type {
  acceptOrderBudgetSchema,
  planRateSchema,
  seasonBudgetSchema,
} from "../planning/budget/http/budget-payloads.js";
import type { AdminForecastsController } from "../planning/forecast/http/admin-forecasts.controller.js";
import type { AdminPurchaseProposalsController } from "../planning/proposal/http/admin-purchase-proposals.controller.js";
import type { draftProposalSchema } from "../planning/proposal/http/proposal-payloads.js";
import type { AdminPlanningSettingsController } from "../planning/sales-plan/http/admin-planning-settings.controller.js";
import type {
  coverageSchema,
  sizeCurveSchema,
} from "../planning/sales-plan/http/planning-settings-payloads.js";
import type { AdminSeasonsController } from "../planning/season/http/admin-seasons.controller.js";
import type { seasonProductSchema, seasonSchema } from "../planning/season/http/season-payloads.js";
import type { AdminPurchaseOrderPricesController } from "../purchase-order/http/admin-purchase-order-prices.controller.js";
import type { AdminPurchaseOrdersController } from "../purchase-order/http/admin-purchase-orders.controller.js";
import type {
  addPackLineSchema,
  addPieceLineSchema,
  draftPurchaseOrderSchema,
  estimatedArrivalSchema,
  orderSeasonSchema,
  reduceLineSchema,
  supplierOrderReferenceSchema,
  unitPriceSchema,
} from "../purchase-order/http/purchase-order-payloads.js";
import type { AdminPurchasingReferencesController } from "../references/http/admin-purchasing-references.controller.js";
import type { AdminShipmentsController } from "../shipment/http/admin-shipments.controller.js";
import type {
  planShipmentSchema,
  shipmentArrivalSchema,
  shipmentDepartureSchema,
  shipmentDestinationSchema,
  shipmentDetailsSchema,
  shipmentEtaSchema,
  shipmentLineSchema,
} from "../shipment/http/shipment-payloads.js";
import type { AdminSupplierInvoicesController } from "../supplier-invoice/http/admin-supplier-invoices.controller.js";
import type {
  acceptGapSchema,
  draftInvoiceSchema,
  invoiceDetailsSchema,
  invoiceLineSchema,
  reverseInvoiceSchema,
} from "../supplier-invoice/http/supplier-invoice-payloads.js";
import type { AdminSupplierPacksController } from "../supplier-pack/http/admin-supplier-packs.controller.js";
import type { declareSupplierPackSchema } from "../supplier-pack/http/supplier-pack-payloads.js";
import type { AdminSupplierReturnValuesController } from "../supplier-return/http/admin-supplier-return-values.controller.js";
import type { AdminSupplierReturnsController } from "../supplier-return/http/admin-supplier-returns.controller.js";
import type {
  draftReturnSchema,
  refuseReturnSchema,
  returnLineKeySchema,
  returnLineSchema,
  supplierCreditSchema,
} from "../supplier-return/http/supplier-return-payloads.js";
import type { AdminSuppliersController } from "../supplier/http/admin-suppliers.controller.js";
import type { supplierDetailsSchema } from "../supplier/http/supplier-payloads.js";
import { FolieShopPurchasingModule } from "../purchasing.module.js";

/** Aucun écran ne l'appelle : pas de contrat. Le jour où un écran la lit, sa preuve s'écrit ici. */
const noContract = (): void => undefined;
/** Un fichier, pas du JSON. */
const fileAnswer = (): void => undefined;
/** Le cron du Worker l'appelle, jamais un écran. */
const cronOnly = (): void => undefined;

/**
 * Chaque route, son contrat et son corps. `tsc` les confronte
 * (`pnpm typecheck:tests`) ; ce test-ci ne tient que la liste : une route
 * ajoutée sans preuve le fait échouer.
 */
const PROOFS = {
  "AdminIncomingSupplyController.incoming": noContract,
  "AdminIncomingSupplyController.toShip": () => {
    serves<readonly FolieShopItemToShipView[]>()(answer<AdminIncomingSupplyController, "toShip">());
  },
  "AdminLandedCostsController.of": () => {
    serves<FolieShopLandedCostsView>()(answer<AdminLandedCostsController, "of">());
  },
  "AdminLandedCostsController.add": () => {
    serves<FolieShopCreatedView>()(answer<AdminLandedCostsController, "add">());
    takes<typeof addLandedCostSchema>()(payload<AddFolieShopLandedCostPayload>());
  },
  "AdminLandedCostsController.addLate": () => {
    serves<FolieShopCreatedView>()(answer<AdminLandedCostsController, "addLate">());
    takes<typeof addLandedCostSchema>()(payload<AddFolieShopLandedCostPayload>());
  },
  "AdminLandedCostsController.reverse": () => {
    serves<void>()(answer<AdminLandedCostsController, "reverse">());
    takes<typeof reverseLandedCostSchema>()(payload<ReverseFolieShopLandedCostPayload>());
  },
  "AdminLandedCostsController.withdraw": () =>
    serves<void>()(answer<AdminLandedCostsController, "withdraw">()),
  "AdminPackingListsController.preview": () => {
    serves<FolieShopPackingListPreviewView>()(answer<AdminPackingListsController, "preview">());
    takes<typeof packingListRequestSchema>()(payload<FolieShopPackingListRequest>());
  },
  "AdminPackingListsController.import": () => {
    serves<FolieShopCreatedView>()(answer<AdminPackingListsController, "import">());
    takes<typeof packingListRequestSchema>()(payload<FolieShopPackingListRequest>());
  },
  "AdminPackingListsController.file": fileAnswer,
  "AdminSeasonBudgetsController.order": () => {
    serves<FolieShopOrderBudgetView>()(answer<AdminSeasonBudgetsController, "order">());
  },
  "AdminSeasonBudgetsController.accept": () => {
    serves<void>()(answer<AdminSeasonBudgetsController, "accept">());
    takes<typeof acceptOrderBudgetSchema>()(payload<AcceptFolieShopOrderBudgetPayload>());
  },
  "AdminSeasonBudgetsController.one": () => {
    serves<FolieShopSeasonBudgetView>()(answer<AdminSeasonBudgetsController, "one">());
  },
  "AdminSeasonBudgetsController.setBudget": () => {
    serves<void>()(answer<AdminSeasonBudgetsController, "setBudget">());
    takes<typeof seasonBudgetSchema>()(payload<SetFolieShopSeasonBudgetPayload>());
  },
  "AdminSeasonBudgetsController.setRate": () => {
    serves<void>()(answer<AdminSeasonBudgetsController, "setRate">());
    takes<typeof planRateSchema>()(payload<SetFolieShopPlanRatePayload>());
  },
  "AdminForecastsController.list": () => {
    serves<FolieShopForecastsView>()(answer<AdminForecastsController, "list">());
  },
  "AdminPurchaseProposalsController.current": () => {
    serves<FolieShopPurchaseProposalView>()(answer<AdminPurchaseProposalsController, "current">());
  },
  "AdminPurchaseProposalsController.draft": () => {
    serves<FolieShopCreatedView>()(answer<AdminPurchaseProposalsController, "draft">());
    takes<typeof draftProposalSchema>()(payload<DraftFolieShopPurchaseProposalPayload>());
  },
  "AdminPlanningSettingsController.all": () => {
    serves<readonly FolieShopCategoryPlanningView[]>()(
      answer<AdminPlanningSettingsController, "all">(),
    );
  },
  "AdminPlanningSettingsController.setCoverage": () => {
    serves<void>()(answer<AdminPlanningSettingsController, "setCoverage">());
    takes<typeof coverageSchema>()(payload<SetFolieShopPurchaseCoveragePayload>());
  },
  "AdminPlanningSettingsController.withdrawCoverage": () =>
    serves<void>()(answer<AdminPlanningSettingsController, "withdrawCoverage">()),
  "AdminPlanningSettingsController.setSizeCurve": () => {
    serves<void>()(answer<AdminPlanningSettingsController, "setSizeCurve">());
    takes<typeof sizeCurveSchema>()(payload<SetFolieShopSizeCurvePayload>());
  },
  "AdminPlanningSettingsController.withdrawSizeCurve": () =>
    serves<void>()(answer<AdminPlanningSettingsController, "withdrawSizeCurve">()),
  "AdminSeasonsController.list": () => {
    serves<readonly FolieShopSeasonSummaryView[]>()(answer<AdminSeasonsController, "list">());
  },
  "AdminSeasonsController.one": () => {
    serves<FolieShopSeasonView>()(answer<AdminSeasonsController, "one">());
  },
  "AdminSeasonsController.salesPlan": () => {
    serves<FolieShopSalesPlanView>()(answer<AdminSeasonsController, "salesPlan">());
  },
  "AdminSeasonsController.sellThrough": () => {
    serves<FolieShopSellThroughView>()(answer<AdminSeasonsController, "sellThrough">());
  },
  "AdminSeasonsController.declare": () => {
    serves<FolieShopCreatedView>()(answer<AdminSeasonsController, "declare">());
    takes<typeof seasonSchema>()(payload<FolieShopSeasonDetails>());
  },
  "AdminSeasonsController.change": () => {
    serves<void>()(answer<AdminSeasonsController, "change">());
    takes<typeof seasonSchema>()(payload<FolieShopSeasonDetails>());
  },
  "AdminSeasonsController.archive": () =>
    serves<void>()(answer<AdminSeasonsController, "archive">()),
  "AdminSeasonsController.restore": () =>
    serves<void>()(answer<AdminSeasonsController, "restore">()),
  "AdminSeasonsController.setProduct": () => {
    serves<void>()(answer<AdminSeasonsController, "setProduct">());
    takes<typeof seasonProductSchema>()(payload<SetFolieShopSeasonProductPayload>());
  },
  "AdminSeasonsController.removeProduct": () =>
    serves<void>()(answer<AdminSeasonsController, "removeProduct">()),
  "AdminPurchaseOrderPricesController.one": () => {
    serves<FolieShopPurchaseOrderPricingView>()(
      answer<AdminPurchaseOrderPricesController, "one">(),
    );
  },
  "AdminPurchaseOrderPricesController.price": () => {
    serves<void>()(answer<AdminPurchaseOrderPricesController, "price">());
    takes<typeof unitPriceSchema>()(payload<SetFolieShopUnitPricePayload>());
  },
  "AdminPurchaseOrdersController.list": () => {
    serves<readonly FolieShopPurchaseOrderSummaryView[]>()(
      answer<AdminPurchaseOrdersController, "list">(),
    );
  },
  "AdminPurchaseOrdersController.one": () => {
    serves<FolieShopPurchaseOrderView>()(answer<AdminPurchaseOrdersController, "one">());
  },
  "AdminPurchaseOrdersController.draft": () => {
    serves<FolieShopCreatedView>()(answer<AdminPurchaseOrdersController, "draft">());
    takes<typeof draftPurchaseOrderSchema>()(payload<DraftFolieShopPurchaseOrderPayload>());
  },
  "AdminPurchaseOrdersController.addPieceLine": () => {
    serves<FolieShopCreatedView>()(answer<AdminPurchaseOrdersController, "addPieceLine">());
    takes<typeof addPieceLineSchema>()(payload<FolieShopSkuPieces>());
  },
  "AdminPurchaseOrdersController.addPackLine": () => {
    serves<FolieShopCreatedView>()(answer<AdminPurchaseOrdersController, "addPackLine">());
    takes<typeof addPackLineSchema>()(payload<AddFolieShopPackLinePayload>());
  },
  "AdminPurchaseOrdersController.removeLine": () =>
    serves<void>()(answer<AdminPurchaseOrdersController, "removeLine">()),
  "AdminPurchaseOrdersController.reduceLine": () => {
    serves<void>()(answer<AdminPurchaseOrdersController, "reduceLine">());
    takes<typeof reduceLineSchema>()(payload<FolieShopSkuPieces>());
  },
  "AdminPurchaseOrdersController.changeEstimatedArrival": () => {
    serves<void>()(answer<AdminPurchaseOrdersController, "changeEstimatedArrival">());
    takes<typeof estimatedArrivalSchema>()(payload<ChangeFolieShopEstimatedArrivalPayload>());
  },
  "AdminPurchaseOrdersController.changeSupplierReference": () => {
    serves<void>()(answer<AdminPurchaseOrdersController, "changeSupplierReference">());
    takes<typeof supplierOrderReferenceSchema>()(
      payload<ChangeFolieShopSupplierReferencePayload>(),
    );
  },
  "AdminPurchaseOrdersController.changeSeason": () => {
    serves<void>()(answer<AdminPurchaseOrdersController, "changeSeason">());
    takes<typeof orderSeasonSchema>()(payload<ChangeFolieShopOrderSeasonPayload>());
  },
  "AdminPurchaseOrdersController.place": () =>
    serves<void>()(answer<AdminPurchaseOrdersController, "place">()),
  "AdminPurchaseOrdersController.cancel": () =>
    serves<void>()(answer<AdminPurchaseOrdersController, "cancel">()),
  "AdminPurchaseOrdersController.close": () =>
    serves<void>()(answer<AdminPurchaseOrdersController, "close">()),
  "AdminPurchasingReferencesController.products": () => {
    serves<FolieShopDirectoryProductsView>()(
      answer<AdminPurchasingReferencesController, "products">(),
    );
  },
  "AdminPurchasingReferencesController.categories": () => {
    serves<FolieShopDirectoryCategoriesView>()(
      answer<AdminPurchasingReferencesController, "categories">(),
    );
  },
  "AdminPurchasingReferencesController.currencies": () => {
    serves<readonly FolieShopCurrencyView[]>()(
      answer<AdminPurchasingReferencesController, "currencies">(),
    );
  },
  "AdminPurchasingReferencesController.warehouses": () => {
    serves<readonly FolieShopDestinationWarehouseView[]>()(
      answer<AdminPurchasingReferencesController, "warehouses">(),
    );
  },
  "AdminShipmentsController.list": () => {
    serves<readonly FolieShopShipmentSummaryView[]>()(answer<AdminShipmentsController, "list">());
  },
  "AdminShipmentsController.one": () => {
    serves<FolieShopShipmentView>()(answer<AdminShipmentsController, "one">());
  },
  "AdminShipmentsController.plan": () => {
    serves<FolieShopCreatedView>()(answer<AdminShipmentsController, "plan">());
    takes<typeof planShipmentSchema>()(payload<PlanFolieShopShipmentPayload>());
  },
  "AdminShipmentsController.changeDetails": () => {
    serves<void>()(answer<AdminShipmentsController, "changeDetails">());
    takes<typeof shipmentDetailsSchema>()(payload<ChangeFolieShopShipmentDetailsPayload>());
  },
  "AdminShipmentsController.changeDestination": () => {
    serves<void>()(answer<AdminShipmentsController, "changeDestination">());
    takes<typeof shipmentDestinationSchema>()(payload<ChangeFolieShopShipmentDestinationPayload>());
  },
  "AdminShipmentsController.changeExpectedArrival": () => {
    serves<void>()(answer<AdminShipmentsController, "changeExpectedArrival">());
    takes<typeof shipmentEtaSchema>()(payload<ChangeFolieShopExpectedArrivalPayload>());
  },
  "AdminShipmentsController.setLine": () => {
    serves<void>()(answer<AdminShipmentsController, "setLine">());
    takes<typeof shipmentLineSchema>()(payload<SetFolieShopShipmentLinePayload>());
  },
  "AdminShipmentsController.removeLine": () =>
    serves<void>()(answer<AdminShipmentsController, "removeLine">()),
  "AdminShipmentsController.depart": () => {
    serves<void>()(answer<AdminShipmentsController, "depart">());
    takes<typeof shipmentDepartureSchema>()(payload<RecordFolieShopDeparturePayload>());
  },
  "AdminShipmentsController.arrive": () => {
    serves<void>()(answer<AdminShipmentsController, "arrive">());
    takes<typeof shipmentArrivalSchema>()(payload<RecordFolieShopArrivalPayload>());
  },
  "AdminShipmentsController.cancel": () =>
    serves<void>()(answer<AdminShipmentsController, "cancel">()),
  "AdminShipmentsController.declareLost": () =>
    serves<void>()(answer<AdminShipmentsController, "declareLost">()),
  "ShipmentLatenessSweepController.sweep": cronOnly,
  "AdminSupplierInvoicesController.list": () => {
    serves<readonly FolieShopSupplierInvoiceSummaryView[]>()(
      answer<AdminSupplierInvoicesController, "list">(),
    );
  },
  "AdminSupplierInvoicesController.liabilities": noContract,
  "AdminSupplierInvoicesController.one": () => {
    serves<FolieShopSupplierInvoiceView>()(answer<AdminSupplierInvoicesController, "one">());
  },
  "AdminSupplierInvoicesController.draft": () => {
    serves<FolieShopCreatedView>()(answer<AdminSupplierInvoicesController, "draft">());
    takes<typeof draftInvoiceSchema>()(payload<DraftFolieShopSupplierInvoicePayload>());
  },
  "AdminSupplierInvoicesController.changeDetails": () => {
    serves<void>()(answer<AdminSupplierInvoicesController, "changeDetails">());
    takes<typeof invoiceDetailsSchema>()(payload<ChangeFolieShopSupplierInvoiceDetailsPayload>());
  },
  "AdminSupplierInvoicesController.setLine": () => {
    serves<void>()(answer<AdminSupplierInvoicesController, "setLine">());
    takes<typeof invoiceLineSchema>()(payload<SetFolieShopSupplierInvoiceLinePayload>());
  },
  "AdminSupplierInvoicesController.removeLine": () =>
    serves<void>()(answer<AdminSupplierInvoicesController, "removeLine">()),
  "AdminSupplierInvoicesController.acceptGap": () => {
    serves<void>()(answer<AdminSupplierInvoicesController, "acceptGap">());
    takes<typeof acceptGapSchema>()(payload<AcceptFolieShopInvoiceGapPayload>());
  },
  "AdminSupplierInvoicesController.validate": () =>
    serves<void>()(answer<AdminSupplierInvoicesController, "validate">()),
  "AdminSupplierInvoicesController.reverse": () => {
    serves<void>()(answer<AdminSupplierInvoicesController, "reverse">());
    takes<typeof reverseInvoiceSchema>()(payload<ReverseFolieShopSupplierInvoicePayload>());
  },
  "AdminSupplierInvoicesController.cancel": () =>
    serves<void>()(answer<AdminSupplierInvoicesController, "cancel">()),
  "AdminSupplierPacksController.list": () => {
    serves<readonly FolieShopSupplierPackView[]>()(answer<AdminSupplierPacksController, "list">());
  },
  "AdminSupplierPacksController.one": () => {
    serves<FolieShopSupplierPackView>()(answer<AdminSupplierPacksController, "one">());
  },
  "AdminSupplierPacksController.declare": () => {
    serves<FolieShopCreatedView>()(answer<AdminSupplierPacksController, "declare">());
    takes<typeof declareSupplierPackSchema>()(payload<DeclareFolieShopSupplierPackPayload>());
  },
  "AdminSupplierPacksController.archive": () =>
    serves<void>()(answer<AdminSupplierPacksController, "archive">()),
  "AdminSupplierReturnValuesController.one": () => {
    serves<FolieShopSupplierReturnValueView>()(
      answer<AdminSupplierReturnValuesController, "one">(),
    );
  },
  "AdminSupplierReturnValuesController.credit": () => {
    serves<void>()(answer<AdminSupplierReturnValuesController, "credit">());
    takes<typeof supplierCreditSchema>()(payload<CreditFolieShopSupplierReturnPayload>());
  },
  "AdminSupplierReturnsController.list": () => {
    serves<readonly FolieShopSupplierReturnSummaryView[]>()(
      answer<AdminSupplierReturnsController, "list">(),
    );
  },
  "AdminSupplierReturnsController.one": () => {
    serves<FolieShopSupplierReturnView>()(answer<AdminSupplierReturnsController, "one">());
  },
  "AdminSupplierReturnsController.draft": () => {
    serves<FolieShopCreatedView>()(answer<AdminSupplierReturnsController, "draft">());
    takes<typeof draftReturnSchema>()(payload<DraftFolieShopSupplierReturnPayload>());
  },
  "AdminSupplierReturnsController.setLine": () => {
    serves<void>()(answer<AdminSupplierReturnsController, "setLine">());
    takes<typeof returnLineSchema>()(payload<SetFolieShopSupplierReturnLinePayload>());
  },
  "AdminSupplierReturnsController.removeLine": () => {
    serves<void>()(answer<AdminSupplierReturnsController, "removeLine">());
    takes<typeof returnLineKeySchema>()(payload<FolieShopSupplierReturnLineKey>());
  },
  "AdminSupplierReturnsController.ship": () =>
    serves<void>()(answer<AdminSupplierReturnsController, "ship">()),
  "AdminSupplierReturnsController.refuse": () => {
    serves<void>()(answer<AdminSupplierReturnsController, "refuse">());
    takes<typeof refuseReturnSchema>()(payload<RefuseFolieShopSupplierReturnPayload>());
  },
  "AdminSupplierReturnsController.cancel": () =>
    serves<void>()(answer<AdminSupplierReturnsController, "cancel">()),
  "AdminSuppliersController.list": () => {
    serves<readonly FolieShopSupplierView[]>()(answer<AdminSuppliersController, "list">());
  },
  "AdminSuppliersController.one": () => {
    serves<FolieShopSupplierView>()(answer<AdminSuppliersController, "one">());
  },
  "AdminSuppliersController.declare": () => {
    serves<FolieShopCreatedView>()(answer<AdminSuppliersController, "declare">());
    takes<typeof supplierDetailsSchema>()(payload<FolieShopSupplierDetails>());
  },
  "AdminSuppliersController.changeDetails": () => {
    serves<void>()(answer<AdminSuppliersController, "changeDetails">());
    takes<typeof supplierDetailsSchema>()(payload<FolieShopSupplierDetails>());
  },
  "AdminSuppliersController.archive": () =>
    serves<void>()(answer<AdminSuppliersController, "archive">()),
  "AdminSuppliersController.restore": () =>
    serves<void>()(answer<AdminSuppliersController, "restore">()),
} satisfies WireProofs;

describe("Les achats et leurs contrats", () => {
  it("chaque route a sa preuve, vérifiée par le compilateur", () => {
    expect(Object.keys(PROOFS).sort()).toEqual(routesOf(FolieShopPurchasingModule));
  });
});
