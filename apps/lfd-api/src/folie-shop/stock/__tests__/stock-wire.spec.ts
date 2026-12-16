import type {
  AddFolieShopStockBinPayload,
  AttachFolieShopItemPayload,
  ChangeFolieShopTransferArrivalPayload,
  CountFolieShopDiscrepanciesPayload,
  DeclareFolieShopKitRecipePayload,
  DeclareFolieShopWriteOffPayload,
  DraftFolieShopReplenishmentPayload,
  DraftFolieShopTransferPayload,
  FinishFolieShopStockCountPayload,
  FolieShopAllocationProposalLineView,
  FolieShopApprovalThresholdView,
  FolieShopArchivedProductStockView,
  FolieShopArticleCodeView,
  FolieShopArticlePrintLabelView,
  FolieShopAttachableItemView,
  FolieShopAwaitedShipmentView,
  FolieShopCostVariancesView,
  FolieShopCountCadenceView,
  FolieShopCreatedView,
  FolieShopCurrentStockValueView,
  FolieShopCustomerReturnValueView,
  FolieShopCustomerReturnView,
  FolieShopCycleCountListView,
  FolieShopItemStockValueView,
  FolieShopItemStockView,
  FolieShopKitOrderPayload,
  FolieShopKitOrderValueView,
  FolieShopKitOrderView,
  FolieShopKitRecipeView,
  FolieShopPastStockValueView,
  FolieShopPendingApprovalsView,
  FolieShopPickingListView,
  FolieShopPreorderQuotaView,
  FolieShopReceiptSummaryView,
  FolieShopReceiptValueView,
  FolieShopReceiptView,
  FolieShopReplenishmentProposalView,
  FolieShopReplenishmentRuleView,
  FolieShopSalesCostsView,
  FolieShopShopSalesView,
  FolieShopStockCountSummaryView,
  FolieShopStockCountValueView,
  FolieShopStockCountView,
  FolieShopStockDiscrepancyView,
  FolieShopStockLocationView,
  FolieShopStockLossesView,
  FolieShopStockPeriodView,
  FolieShopStockWithBinsView,
  FolieShopTransferSummaryView,
  FolieShopTransferView,
  FolieShopVariantWithoutStockView,
  FolieShopWebSourceSettings,
  FolieShopWebSourceView,
  FolieShopWriteOffValueView,
  FolieShopWriteOffView,
  MoveFolieShopAllocationPayload,
  MoveFolieShopStockBinsPayload,
  OpenFolieShopCycleCountPayload,
  OpenFolieShopHostedLocationPayload,
  OpenFolieShopPhysicalLocationPayload,
  OpenFolieShopReceiptPayload,
  OpenFolieShopStockCountPayload,
  OpenFolieShopTransitPayload,
  ProposeFolieShopAllocationPayload,
  RaiseFolieShopStockDoubtPayload,
  ReceiveFolieShopTransferPayload,
  RecordFolieShopArrivalScansPayload,
  RecordFolieShopCustomerReturnPayload,
  RecordFolieShopPickScansPayload,
  RecordFolieShopReceiptScansPayload,
  RecordFolieShopShopSalesPayload,
  RecordFolieShopStockCountScansPayload,
  RecountFolieShopStockLinePayload,
  RefuseFolieShopApprovalPayload,
  RenameFolieShopStockLocationPayload,
  SetFolieShopApprovalThresholdPayload,
  SetFolieShopCountedLinePayload,
  SetFolieShopPreorderCapPayload,
  SetFolieShopProductReplenishmentPayload,
  SetFolieShopReceiptCountPayload,
  SetFolieShopReceiptRatePayload,
  SetFolieShopReceivingBinPayload,
  SetFolieShopReplenishmentRulesPayload,
  SetFolieShopTransferCountPayload,
  SetFolieShopTransferLinePayload,
  SetFolieShopTransferPicksPayload,
  WithdrawFolieShopReplenishmentRulesPayload,
} from "@lfd/backoffice-contracts";

import {
  answer,
  payload,
  routesOf,
  serves,
  takes,
  type WireProofs,
} from "../../../platform/shared/http/__tests__/wire-proofs.js";
import type { AdminStockAllocationsController } from "../allocation/http/admin-stock-allocations.controller.js";
import type {
  moveAllocationSchema,
  proposeAllocationSchema,
} from "../allocation/http/allocation-payloads.js";
import type {
  AdminStockApprovalsController,
  thresholdSchema,
} from "../approval/http/admin-stock-approvals.controller.js";
import type { AdminStockArticlesController } from "../article/http/admin-stock-articles.controller.js";
import type { AdminStockAvailabilityController } from "../availability/http/admin-stock-availability.controller.js";
import type {
  AdminStockBinMovesController,
  binMovesSchema,
} from "../bin-move/http/admin-stock-bin-moves.controller.js";
import type { AdminStockCatalogueController } from "../catalogue-follow/http/admin-stock-catalogue.controller.js";
import type { AdminStockCountValuesController } from "../count/http/admin-stock-count-values.controller.js";
import type { AdminStockCountsController } from "../count/http/admin-stock-counts.controller.js";
import type {
  countScansSchema,
  countedLineSchema,
  finishCountSchema,
  openCountSchema,
  recountSchema,
  sendBackSchema,
} from "../count/http/count-payloads.js";
import type { AdminCustomerReturnValuesController } from "../customer-return/http/admin-customer-return-values.controller.js";
import type { AdminCustomerReturnsController } from "../customer-return/http/admin-customer-returns.controller.js";
import type { customerReturnSchema } from "../customer-return/http/customer-return-payloads.js";
import type { AdminCycleCountsController } from "../cycle-count/http/admin-cycle-counts.controller.js";
import type {
  countCadenceSchema,
  openCycleCountSchema,
} from "../cycle-count/http/cycle-count-payloads.js";
import type {
  AdminStockDiscrepanciesController,
  discrepancyCountSchema,
} from "../discrepancy/http/admin-stock-discrepancies.controller.js";
import type {
  AdminStockDoubtsController,
  raiseDoubtSchema,
} from "../doubt/http/admin-stock-doubts.controller.js";
import type { AdminWebSourcesController } from "../fulfillment/http/admin-web-sources.controller.js";
import type { webSourceSchema } from "../fulfillment/http/web-source-payloads.js";
import type { AdminKitOrderValuesController } from "../kit/http/admin-kit-order-values.controller.js";
import type { AdminKitOrdersController } from "../kit/http/admin-kit-orders.controller.js";
import type { AdminKitRecipesController } from "../kit/http/admin-kit-recipes.controller.js";
import type { declareKitRecipeSchema, kitOrderSchema } from "../kit/http/kit-payloads.js";
import type { AdminStockLocationsController } from "../location/http/admin-stock-locations.controller.js";
import type {
  addStockBinSchema,
  openHostedLocationSchema,
  openPhysicalLocationSchema,
  openTransitSchema,
  renameLocationSchema,
} from "../location/http/stock-location-payloads.js";
import type { AdminPreorderQuotasController } from "../preorder/http/admin-preorder-quotas.controller.js";
import type { preorderCapSchema } from "../preorder/http/preorder-payloads.js";
import type { AdminStockReceiptValuesController } from "../receipt/http/admin-stock-receipt-values.controller.js";
import type { AdminStockReceiptsController } from "../receipt/http/admin-stock-receipts.controller.js";
import type {
  attachItemSchema,
  openReceiptSchema,
  receiptCountSchema,
  receiptRateSchema,
  receivingBinSchema,
  recordScansSchema,
} from "../receipt/http/stock-receipt-payloads.js";
import type { AdminReplenishmentProposalsController } from "../replenishment/http/admin-replenishment-proposals.controller.js";
import type { AdminReplenishmentRulesController } from "../replenishment/http/admin-replenishment-rules.controller.js";
import type {
  draftReplenishmentSchema,
  setProductRulesSchema,
  setRulesSchema,
  withdrawRulesSchema,
} from "../replenishment/http/replenishment-payloads.js";
import type { AdminShopSalesController } from "../shop-sales/http/admin-shop-sales.controller.js";
import type { recordShopSalesSchema } from "../shop-sales/http/shop-sales-payloads.js";
import type { AdminStockTransferCountsController } from "../transfer/http/admin-stock-transfer-counts.controller.js";
import type { AdminStockTransfersController } from "../transfer/http/admin-stock-transfers.controller.js";
import type {
  arrivalScansSchema,
  draftTransferSchema,
  pickScansSchema,
  receiveTransferSchema,
  transferArrivalSchema,
  transferCountSchema,
  transferLineSchema,
  transferPicksSchema,
} from "../transfer/http/transfer-payloads.js";
import type { AdminStockValuationController } from "../valuation/http/admin-stock-valuation.controller.js";
import type { AdminStockWriteOffValuesController } from "../write-off/http/admin-stock-write-off-values.controller.js";
import type { AdminStockWriteOffsController } from "../write-off/http/admin-stock-write-offs.controller.js";
import type {
  declareWriteOffSchema,
  rejectWriteOffSchema,
} from "../write-off/http/write-off-payloads.js";
import { FolieShopStockModule } from "../stock.module.js";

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
  "AdminStockAllocationsController.propose": () => {
    serves<readonly FolieShopAllocationProposalLineView[]>()(
      answer<AdminStockAllocationsController, "propose">(),
    );
    takes<typeof proposeAllocationSchema>()(payload<ProposeFolieShopAllocationPayload>());
  },
  "AdminStockAllocationsController.move": () => {
    serves<FolieShopCreatedView>()(answer<AdminStockAllocationsController, "move">());
    takes<typeof moveAllocationSchema>()(payload<MoveFolieShopAllocationPayload>());
  },
  "AdminStockApprovalsController.pending": () => {
    serves<FolieShopPendingApprovalsView>()(answer<AdminStockApprovalsController, "pending">());
  },
  "AdminStockApprovalsController.threshold": () => {
    serves<FolieShopApprovalThresholdView>()(answer<AdminStockApprovalsController, "threshold">());
  },
  "AdminStockApprovalsController.setThreshold": () => {
    serves<void>()(answer<AdminStockApprovalsController, "setThreshold">());
    takes<typeof thresholdSchema>()(payload<SetFolieShopApprovalThresholdPayload>());
  },
  "AdminStockArticlesController.byCode": () => {
    serves<readonly FolieShopArticleCodeView[]>()(answer<AdminStockArticlesController, "byCode">());
  },
  "AdminStockArticlesController.labels": () => {
    serves<readonly FolieShopArticlePrintLabelView[]>()(
      answer<AdminStockArticlesController, "labels">(),
    );
  },
  "AdminStockAvailabilityController.onHand": noContract,
  "AdminStockAvailabilityController.incoming": noContract,
  "AdminStockAvailabilityController.item": () => {
    // Ses emplacements ne redisent pas l'article, que la fiche nomme une fois.
    serves<FolieShopItemStockView>()(answer<AdminStockAvailabilityController, "item">(), [
      "article",
    ]);
  },
  "AdminStockAvailabilityController.location": () => {
    serves<readonly FolieShopStockWithBinsView[]>()(
      answer<AdminStockAvailabilityController, "location">(),
    );
  },
  "AdminStockBinMovesController.move": () => {
    serves<FolieShopCreatedView>()(answer<AdminStockBinMovesController, "move">());
    takes<typeof binMovesSchema>()(payload<MoveFolieShopStockBinsPayload>());
  },
  "AdminStockCatalogueController.archivedProducts": () => {
    serves<readonly FolieShopArchivedProductStockView[]>()(
      answer<AdminStockCatalogueController, "archivedProducts">(),
    );
  },
  "AdminStockCatalogueController.withoutStock": () => {
    serves<readonly FolieShopVariantWithoutStockView[]>()(
      answer<AdminStockCatalogueController, "withoutStock">(),
    );
  },
  "AdminStockCountValuesController.one": () => {
    serves<FolieShopStockCountValueView>()(answer<AdminStockCountValuesController, "one">());
  },
  "AdminStockCountValuesController.approve": () =>
    serves<void>()(answer<AdminStockCountValuesController, "approve">()),
  "AdminStockCountValuesController.sendBack": () => {
    serves<void>()(answer<AdminStockCountValuesController, "sendBack">());
    takes<typeof sendBackSchema>()(payload<RefuseFolieShopApprovalPayload>());
  },
  "AdminStockCountsController.list": () => {
    serves<readonly FolieShopStockCountSummaryView[]>()(
      answer<AdminStockCountsController, "list">(),
    );
  },
  "AdminStockCountsController.one": () => {
    serves<FolieShopStockCountView>()(answer<AdminStockCountsController, "one">());
  },
  "AdminStockCountsController.open": () => {
    serves<FolieShopCreatedView>()(answer<AdminStockCountsController, "open">());
    takes<typeof openCountSchema>()(payload<OpenFolieShopStockCountPayload>());
  },
  "AdminStockCountsController.scan": () => {
    serves<void>()(answer<AdminStockCountsController, "scan">());
    takes<typeof countScansSchema>()(payload<RecordFolieShopStockCountScansPayload>());
  },
  "AdminStockCountsController.setCounted": () => {
    serves<void>()(answer<AdminStockCountsController, "setCounted">());
    takes<typeof countedLineSchema>()(payload<SetFolieShopCountedLinePayload>());
  },
  "AdminStockCountsController.recount": () => {
    serves<void>()(answer<AdminStockCountsController, "recount">());
    takes<typeof recountSchema>()(payload<RecountFolieShopStockLinePayload>());
  },
  "AdminStockCountsController.dismissScan": () =>
    serves<void>()(answer<AdminStockCountsController, "dismissScan">()),
  "AdminStockCountsController.finish": () => {
    serves<void>()(answer<AdminStockCountsController, "finish">());
    takes<typeof finishCountSchema>()(payload<FinishFolieShopStockCountPayload>());
  },
  "AdminStockCountsController.cancel": () =>
    serves<void>()(answer<AdminStockCountsController, "cancel">()),
  "AdminCycleCountsController.cadence": () => {
    serves<FolieShopCountCadenceView>()(answer<AdminCycleCountsController, "cadence">());
  },
  "AdminCycleCountsController.setCadence": () => {
    serves<void>()(answer<AdminCycleCountsController, "setCadence">());
    takes<typeof countCadenceSchema>()(payload<FolieShopCountCadenceView>());
  },
  "AdminCycleCountsController.list": () => {
    serves<FolieShopCycleCountListView>()(answer<AdminCycleCountsController, "list">());
  },
  "AdminCycleCountsController.open": () => {
    serves<FolieShopCreatedView>()(answer<AdminCycleCountsController, "open">());
    takes<typeof openCycleCountSchema>()(payload<OpenFolieShopCycleCountPayload>());
  },
  "AdminStockDiscrepanciesController.open": () => {
    serves<readonly FolieShopStockDiscrepancyView[]>()(
      answer<AdminStockDiscrepanciesController, "open">(),
    );
  },
  "AdminStockDiscrepanciesController.count": () => {
    serves<FolieShopCreatedView>()(answer<AdminStockDiscrepanciesController, "count">());
    takes<typeof discrepancyCountSchema>()(payload<CountFolieShopDiscrepanciesPayload>());
  },
  "AdminStockDoubtsController.raise": () => {
    serves<void>()(answer<AdminStockDoubtsController, "raise">());
    takes<typeof raiseDoubtSchema>()(payload<RaiseFolieShopStockDoubtPayload>());
  },
  "AdminKitOrderValuesController.one": () => {
    serves<FolieShopKitOrderValueView>()(answer<AdminKitOrderValuesController, "one">());
  },
  "AdminKitOrdersController.list": () => {
    serves<readonly FolieShopKitOrderView[]>()(answer<AdminKitOrdersController, "list">());
  },
  "AdminKitOrdersController.one": () => {
    serves<FolieShopKitOrderView>()(answer<AdminKitOrdersController, "one">());
  },
  "AdminKitOrdersController.assemble": () => {
    serves<FolieShopCreatedView>()(answer<AdminKitOrdersController, "assemble">());
    takes<typeof kitOrderSchema>()(payload<FolieShopKitOrderPayload>());
  },
  "AdminKitOrdersController.disassemble": () => {
    serves<FolieShopCreatedView>()(answer<AdminKitOrdersController, "disassemble">());
    takes<typeof kitOrderSchema>()(payload<FolieShopKitOrderPayload>());
  },
  "AdminKitRecipesController.list": () => {
    serves<readonly FolieShopKitRecipeView[]>()(answer<AdminKitRecipesController, "list">());
  },
  "AdminKitRecipesController.one": () => {
    serves<FolieShopKitRecipeView>()(answer<AdminKitRecipesController, "one">());
  },
  "AdminKitRecipesController.declare": () => {
    serves<FolieShopCreatedView>()(answer<AdminKitRecipesController, "declare">());
    takes<typeof declareKitRecipeSchema>()(payload<DeclareFolieShopKitRecipePayload>());
  },
  "AdminKitRecipesController.archive": () =>
    serves<void>()(answer<AdminKitRecipesController, "archive">()),
  "AdminWebSourcesController.list": () => {
    serves<readonly FolieShopWebSourceView[]>()(answer<AdminWebSourcesController, "list">());
  },
  "AdminWebSourcesController.configure": () => {
    serves<void>()(answer<AdminWebSourcesController, "configure">());
    takes<typeof webSourceSchema>()(payload<FolieShopWebSourceSettings>());
  },
  "AdminPreorderQuotasController.list": () => {
    serves<readonly FolieShopPreorderQuotaView[]>()(
      answer<AdminPreorderQuotasController, "list">(),
    );
  },
  "AdminPreorderQuotasController.setCap": () => {
    serves<void>()(answer<AdminPreorderQuotasController, "setCap">());
    takes<typeof preorderCapSchema>()(payload<SetFolieShopPreorderCapPayload>());
  },
  "AdminPreorderQuotasController.close": () =>
    serves<void>()(answer<AdminPreorderQuotasController, "close">()),
  "AdminCustomerReturnsController.list": () => {
    serves<readonly FolieShopCustomerReturnView[]>()(
      answer<AdminCustomerReturnsController, "list">(),
    );
  },
  "AdminCustomerReturnsController.one": () => {
    serves<FolieShopCustomerReturnView>()(answer<AdminCustomerReturnsController, "one">());
  },
  "AdminCustomerReturnsController.record": () => {
    serves<FolieShopCreatedView>()(answer<AdminCustomerReturnsController, "record">());
    takes<typeof customerReturnSchema>()(payload<RecordFolieShopCustomerReturnPayload>());
  },
  "AdminCustomerReturnValuesController.one": () => {
    serves<FolieShopCustomerReturnValueView>()(
      answer<AdminCustomerReturnValuesController, "one">(),
    );
  },
  "AdminStockChecksController.balances": noContract,
  "AdminStockValueChecksController.values": noContract,
  "AdminStockLocationsController.list": () => {
    serves<readonly FolieShopStockLocationView[]>()(
      answer<AdminStockLocationsController, "list">(),
    );
  },
  "AdminStockLocationsController.one": () => {
    serves<FolieShopStockLocationView>()(answer<AdminStockLocationsController, "one">());
  },
  "AdminStockLocationsController.openPhysical": () => {
    serves<FolieShopCreatedView>()(answer<AdminStockLocationsController, "openPhysical">());
    takes<typeof openPhysicalLocationSchema>()(payload<OpenFolieShopPhysicalLocationPayload>());
  },
  "AdminStockLocationsController.openOnline": () => {
    serves<FolieShopCreatedView>()(answer<AdminStockLocationsController, "openOnline">());
    takes<typeof openHostedLocationSchema>()(payload<OpenFolieShopHostedLocationPayload>());
  },
  "AdminStockLocationsController.openQuarantine": () => {
    serves<FolieShopCreatedView>()(answer<AdminStockLocationsController, "openQuarantine">());
    takes<typeof openHostedLocationSchema>()(payload<OpenFolieShopHostedLocationPayload>());
  },
  "AdminStockLocationsController.openTransit": () => {
    serves<FolieShopCreatedView>()(answer<AdminStockLocationsController, "openTransit">());
    takes<typeof openTransitSchema>()(payload<OpenFolieShopTransitPayload>());
  },
  "AdminStockLocationsController.addBin": () => {
    serves<FolieShopCreatedView>()(answer<AdminStockLocationsController, "addBin">());
    takes<typeof addStockBinSchema>()(payload<AddFolieShopStockBinPayload>());
  },
  "AdminStockLocationsController.archiveBin": () =>
    serves<void>()(answer<AdminStockLocationsController, "archiveBin">()),
  "AdminStockLocationsController.archive": () =>
    serves<void>()(answer<AdminStockLocationsController, "archive">()),
  "AdminStockLocationsController.rename": () => {
    serves<void>()(answer<AdminStockLocationsController, "rename">());
    takes<typeof renameLocationSchema>()(payload<RenameFolieShopStockLocationPayload>());
  },
  "AdminStockLocationsController.reopen": () =>
    serves<void>()(answer<AdminStockLocationsController, "reopen">()),
  "AdminStockLocationsController.reopenBin": () =>
    serves<void>()(answer<AdminStockLocationsController, "reopenBin">()),
  "AdminStockReceiptValuesController.one": () => {
    serves<FolieShopReceiptValueView>()(answer<AdminStockReceiptValuesController, "one">());
  },
  "AdminStockReceiptValuesController.setRate": () => {
    serves<void>()(answer<AdminStockReceiptValuesController, "setRate">());
    takes<typeof receiptRateSchema>()(payload<SetFolieShopReceiptRatePayload>());
  },
  "AdminStockReceiptsController.list": () => {
    serves<readonly FolieShopReceiptSummaryView[]>()(
      answer<AdminStockReceiptsController, "list">(),
    );
  },
  "AdminStockReceiptsController.awaited": () => {
    serves<readonly FolieShopAwaitedShipmentView[]>()(
      answer<AdminStockReceiptsController, "awaited">(),
    );
  },
  "AdminStockReceiptsController.one": () => {
    serves<FolieShopReceiptView>()(answer<AdminStockReceiptsController, "one">());
  },
  "AdminStockReceiptsController.attachable": () => {
    serves<readonly FolieShopAttachableItemView[]>()(
      answer<AdminStockReceiptsController, "attachable">(),
    );
  },
  "AdminStockReceiptsController.open": () => {
    serves<FolieShopCreatedView>()(answer<AdminStockReceiptsController, "open">());
    takes<typeof openReceiptSchema>()(payload<OpenFolieShopReceiptPayload>());
  },
  "AdminStockReceiptsController.changeBin": () => {
    serves<void>()(answer<AdminStockReceiptsController, "changeBin">());
    takes<typeof receivingBinSchema>()(payload<SetFolieShopReceivingBinPayload>());
  },
  "AdminStockReceiptsController.scan": () => {
    serves<void>()(answer<AdminStockReceiptsController, "scan">());
    takes<typeof recordScansSchema>()(payload<RecordFolieShopReceiptScansPayload>());
  },
  "AdminStockReceiptsController.dismissScan": () =>
    serves<void>()(answer<AdminStockReceiptsController, "dismissScan">()),
  "AdminStockReceiptsController.correctCount": () => {
    serves<void>()(answer<AdminStockReceiptsController, "correctCount">());
    takes<typeof receiptCountSchema>()(payload<SetFolieShopReceiptCountPayload>());
  },
  "AdminStockReceiptsController.attach": () => {
    serves<void>()(answer<AdminStockReceiptsController, "attach">());
    takes<typeof attachItemSchema>()(payload<AttachFolieShopItemPayload>());
  },
  "AdminStockReceiptsController.declareOffOrder": () =>
    serves<void>()(answer<AdminStockReceiptsController, "declareOffOrder">()),
  "AdminStockReceiptsController.validate": () =>
    serves<void>()(answer<AdminStockReceiptsController, "validate">()),
  "AdminReplenishmentProposalsController.current": () => {
    serves<FolieShopReplenishmentProposalView>()(
      answer<AdminReplenishmentProposalsController, "current">(),
    );
  },
  "AdminReplenishmentProposalsController.draft": () => {
    serves<FolieShopCreatedView>()(answer<AdminReplenishmentProposalsController, "draft">());
    takes<typeof draftReplenishmentSchema>()(payload<DraftFolieShopReplenishmentPayload>());
  },
  "AdminReplenishmentRulesController.list": () => {
    serves<readonly FolieShopReplenishmentRuleView[]>()(
      answer<AdminReplenishmentRulesController, "list">(),
    );
  },
  "AdminReplenishmentRulesController.set": () => {
    serves<void>()(answer<AdminReplenishmentRulesController, "set">());
    takes<typeof setRulesSchema>()(payload<SetFolieShopReplenishmentRulesPayload>());
  },
  "AdminReplenishmentRulesController.setForProduct": () => {
    serves<void>()(answer<AdminReplenishmentRulesController, "setForProduct">());
    takes<typeof setProductRulesSchema>()(payload<SetFolieShopProductReplenishmentPayload>());
  },
  "AdminReplenishmentRulesController.withdraw": () => {
    serves<void>()(answer<AdminReplenishmentRulesController, "withdraw">());
    takes<typeof withdrawRulesSchema>()(payload<WithdrawFolieShopReplenishmentRulesPayload>());
  },
  "StockReservationSweepController.sweep": cronOnly,
  "AdminShopSalesController.list": () => {
    serves<readonly FolieShopShopSalesView[]>()(answer<AdminShopSalesController, "list">());
  },
  "AdminShopSalesController.one": () => {
    serves<FolieShopShopSalesView>()(answer<AdminShopSalesController, "one">());
  },
  "AdminShopSalesController.record": () => {
    serves<FolieShopCreatedView>()(answer<AdminShopSalesController, "record">());
    takes<typeof recordShopSalesSchema>()(payload<RecordFolieShopShopSalesPayload>());
  },
  "AdminStockTransferCountsController.pickingList": () => {
    serves<FolieShopPickingListView>()(answer<AdminStockTransferCountsController, "pickingList">());
  },
  "AdminStockTransferCountsController.setPicks": () => {
    serves<void>()(answer<AdminStockTransferCountsController, "setPicks">());
    takes<typeof transferPicksSchema>()(payload<SetFolieShopTransferPicksPayload>());
  },
  "AdminStockTransferCountsController.scanPicks": () => {
    serves<void>()(answer<AdminStockTransferCountsController, "scanPicks">());
    takes<typeof pickScansSchema>()(payload<RecordFolieShopPickScansPayload>());
  },
  "AdminStockTransferCountsController.scanArrival": () => {
    serves<void>()(answer<AdminStockTransferCountsController, "scanArrival">());
    takes<typeof arrivalScansSchema>()(payload<RecordFolieShopArrivalScansPayload>());
  },
  "AdminStockTransferCountsController.dismissScan": () =>
    serves<void>()(answer<AdminStockTransferCountsController, "dismissScan">()),
  "AdminStockTransferCountsController.correctCount": () => {
    serves<void>()(answer<AdminStockTransferCountsController, "correctCount">());
    takes<typeof transferCountSchema>()(payload<SetFolieShopTransferCountPayload>());
  },
  "AdminStockTransferCountsController.receive": () => {
    serves<void>()(answer<AdminStockTransferCountsController, "receive">());
    takes<typeof receiveTransferSchema>()(payload<ReceiveFolieShopTransferPayload>());
  },
  "AdminStockTransfersController.list": () => {
    serves<readonly FolieShopTransferSummaryView[]>()(
      answer<AdminStockTransfersController, "list">(),
    );
  },
  "AdminStockTransfersController.one": () => {
    serves<FolieShopTransferView>()(answer<AdminStockTransfersController, "one">());
  },
  "AdminStockTransfersController.draft": () => {
    serves<FolieShopCreatedView>()(answer<AdminStockTransfersController, "draft">());
    takes<typeof draftTransferSchema>()(payload<DraftFolieShopTransferPayload>());
  },
  "AdminStockTransfersController.setLine": () => {
    serves<void>()(answer<AdminStockTransfersController, "setLine">());
    takes<typeof transferLineSchema>()(payload<SetFolieShopTransferLinePayload>());
  },
  "AdminStockTransfersController.removeLine": () =>
    serves<void>()(answer<AdminStockTransfersController, "removeLine">()),
  "AdminStockTransfersController.changeArrival": () => {
    serves<void>()(answer<AdminStockTransfersController, "changeArrival">());
    takes<typeof transferArrivalSchema>()(payload<ChangeFolieShopTransferArrivalPayload>());
  },
  "AdminStockTransfersController.prepare": () =>
    serves<void>()(answer<AdminStockTransfersController, "prepare">()),
  "AdminStockTransfersController.reopen": () =>
    serves<void>()(answer<AdminStockTransfersController, "reopen">()),
  "AdminStockTransfersController.ship": () =>
    serves<void>()(answer<AdminStockTransfersController, "ship">()),
  "AdminStockTransfersController.cancel": () =>
    serves<void>()(answer<AdminStockTransfersController, "cancel">()),
  "AdminStockValuationController.current": () => {
    serves<FolieShopCurrentStockValueView>()(answer<AdminStockValuationController, "current">());
  },
  "AdminStockValuationController.item": () => {
    serves<FolieShopItemStockValueView>()(answer<AdminStockValuationController, "item">());
  },
  "AdminStockValuationController.past": () => {
    serves<FolieShopPastStockValueView>()(answer<AdminStockValuationController, "past">());
  },
  "AdminStockValuationController.period": () => {
    serves<FolieShopStockPeriodView>()(answer<AdminStockValuationController, "period">());
  },
  "AdminStockValuationController.salesCosts": () => {
    serves<FolieShopSalesCostsView>()(answer<AdminStockValuationController, "salesCosts">());
  },
  "AdminStockValuationController.losses": () => {
    serves<FolieShopStockLossesView>()(answer<AdminStockValuationController, "losses">());
  },
  "AdminStockValuationController.variances": () => {
    serves<FolieShopCostVariancesView>()(answer<AdminStockValuationController, "variances">());
  },
  "AdminStockValuationController.monthExport": fileAnswer,
  "AdminStockWriteOffValuesController.one": () => {
    serves<FolieShopWriteOffValueView>()(answer<AdminStockWriteOffValuesController, "one">());
  },
  "AdminStockWriteOffValuesController.approve": () =>
    serves<void>()(answer<AdminStockWriteOffValuesController, "approve">()),
  "AdminStockWriteOffValuesController.reject": () => {
    serves<void>()(answer<AdminStockWriteOffValuesController, "reject">());
    takes<typeof rejectWriteOffSchema>()(payload<RefuseFolieShopApprovalPayload>());
  },
  "AdminStockWriteOffsController.list": () => {
    serves<readonly FolieShopWriteOffView[]>()(answer<AdminStockWriteOffsController, "list">());
  },
  "AdminStockWriteOffsController.one": () => {
    serves<FolieShopWriteOffView>()(answer<AdminStockWriteOffsController, "one">());
  },
  "AdminStockWriteOffsController.declare": () => {
    serves<FolieShopCreatedView>()(answer<AdminStockWriteOffsController, "declare">());
    takes<typeof declareWriteOffSchema>()(payload<DeclareFolieShopWriteOffPayload>());
  },
} satisfies WireProofs;

describe("Le stock et ses contrats", () => {
  it("chaque route a sa preuve, vérifiée par le compilateur", () => {
    expect(Object.keys(PROOFS).sort()).toEqual(routesOf(FolieShopStockModule));
  });
});
