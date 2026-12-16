import type { Provider, Type } from "@nestjs/common";

import { AcceptOrderBudgetHandler } from "./planning/budget/application/accept-order-budget.js";
import { GetOrderBudgetHandler } from "./planning/budget/application/get-order-budget.js";
import { GetSeasonBudgetHandler } from "./planning/budget/application/get-season-budget.js";
import { SeasonBudgetControl } from "./planning/budget/application/season-budget-control.js";
import { SeasonSpendings } from "./planning/budget/application/season-spendings.js";
import { SetSeasonBudgetHandler } from "./planning/budget/application/set-season-budget.js";
import { SetSeasonPlanRateHandler } from "./planning/budget/application/set-season-plan-rate.js";
import { BudgetAcceptances } from "./planning/budget/domain/ports/budget-acceptances.js";
import { OpenToBuyRepository } from "./planning/budget/domain/ports/open-to-buy.repository.js";
import { SeasonPurchasesReader } from "./planning/budget/domain/ports/season-purchases.reader.js";
import { AdminSeasonBudgetsController } from "./planning/budget/http/admin-season-budgets.controller.js";
import { PrismaBudgetAcceptances } from "./planning/budget/infrastructure/prisma-budget-acceptances.js";
import { PrismaOpenToBuyRepository } from "./planning/budget/infrastructure/prisma-open-to-buy.repository.js";
import { PrismaSeasonPurchasesReader } from "./planning/budget/infrastructure/prisma-season-purchases.reader.js";
import { ListForecastsHandler } from "./planning/forecast/application/list-forecasts.js";
import { SalesForecasts } from "./planning/forecast/application/sales-forecasts.js";
import { SetPurchaseCoverageHandler } from "./planning/forecast/application/set-purchase-coverage.js";
import { WithdrawPurchaseCoverageHandler } from "./planning/forecast/application/withdraw-purchase-coverage.js";
import {
  PurchaseCoverageReader,
  PurchaseCoverageRepository,
} from "./planning/forecast/domain/ports/purchase-coverages.js";
import { AdminForecastsController } from "./planning/forecast/http/admin-forecasts.controller.js";
import {
  PrismaPurchaseCoverageReader,
  PrismaPurchaseCoverageRepository,
} from "./planning/forecast/infrastructure/prisma-purchase-coverages.js";
import { DraftPurchaseProposalHandler } from "./planning/proposal/application/draft-purchase-proposal.js";
import { GetPurchaseProposalHandler } from "./planning/proposal/application/get-purchase-proposal.js";
import { PurchaseNeedsBoard } from "./planning/proposal/application/purchase-needs.js";
import { PlanningLock } from "./planning/proposal/domain/ports/planning-lock.js";
import { SourcingReader } from "./planning/proposal/domain/ports/sourcing.reader.js";
import { AdminPurchaseProposalsController } from "./planning/proposal/http/admin-purchase-proposals.controller.js";
import { PrismaPlanningLock } from "./planning/proposal/infrastructure/prisma-planning-lock.js";
import { PrismaSourcingReader } from "./planning/proposal/infrastructure/prisma-sourcing.reader.js";
import { GetPlanningSettingsHandler } from "./planning/sales-plan/application/get-planning-settings.js";
import { GetSalesPlanHandler } from "./planning/sales-plan/application/get-sales-plan.js";
import { GetSellThroughHandler } from "./planning/sales-plan/application/get-sell-through.js";
import { SeasonPlanBoard } from "./planning/sales-plan/application/season-plan-board.js";
import { SetSizeCurveHandler } from "./planning/sales-plan/application/set-size-curve.js";
import { WithdrawSizeCurveHandler } from "./planning/sales-plan/application/withdraw-size-curve.js";
import {
  SizeCurveReader,
  SizeCurveRepository,
} from "./planning/sales-plan/domain/ports/size-curves.js";
import { AdminPlanningSettingsController } from "./planning/sales-plan/http/admin-planning-settings.controller.js";
import {
  PrismaSizeCurveReader,
  PrismaSizeCurveRepository,
} from "./planning/sales-plan/infrastructure/prisma-size-curves.js";
import { ArchiveSeasonHandler } from "./planning/season/application/archive-season.js";
import { ChangeSeasonHandler } from "./planning/season/application/change-season.js";
import { DeclareSeasonHandler } from "./planning/season/application/declare-season.js";
import { GetSeasonHandler } from "./planning/season/application/get-season.js";
import { ListSeasonsHandler } from "./planning/season/application/list-seasons.js";
import { LockableOrderSeasons } from "./planning/season/application/lockable-order-seasons.js";
import { RemoveSeasonProductHandler } from "./planning/season/application/remove-season-product.js";
import { RestoreSeasonHandler } from "./planning/season/application/restore-season.js";
import { SetSeasonProductHandler } from "./planning/season/application/set-season-product.js";
import { SeasonReader } from "./planning/season/domain/ports/season.reader.js";
import { SeasonRepository } from "./planning/season/domain/ports/season.repository.js";
import { AdminSeasonsController } from "./planning/season/http/admin-seasons.controller.js";
import { PrismaSeasonReader } from "./planning/season/infrastructure/prisma-season.reader.js";
import { PrismaSeasonRepository } from "./planning/season/infrastructure/prisma-season.repository.js";
import { SupplyPositions } from "./planning/shared/application/supply-positions.js";
import { DraftedPiecesReader } from "./planning/shared/domain/ports/drafted-pieces.reader.js";
import { PrismaDraftedPiecesReader } from "./planning/shared/infrastructure/prisma-drafted-pieces.reader.js";
import { PurchaseOrderDrafter } from "./purchase-order/application/purchase-order-drafter.js";
import { OrderSeasons } from "./purchase-order/domain/ports/order-seasons.js";
import { SeasonBudgetGate } from "./purchase-order/domain/ports/season-budget.gate.js";

export const PLANNING_CONTROLLERS: readonly Type[] = [
  AdminSeasonsController,
  AdminSeasonBudgetsController,
  AdminPlanningSettingsController,
  AdminForecastsController,
  AdminPurchaseProposalsController,
];

const SEASON_PROVIDERS: readonly Provider[] = [
  { provide: SeasonRepository, useClass: PrismaSeasonRepository },
  { provide: SeasonReader, useClass: PrismaSeasonReader },
  { provide: OrderSeasons, useClass: LockableOrderSeasons },
  DeclareSeasonHandler,
  ChangeSeasonHandler,
  ArchiveSeasonHandler,
  RestoreSeasonHandler,
  SetSeasonProductHandler,
  RemoveSeasonProductHandler,
  ListSeasonsHandler,
  GetSeasonHandler,
];

const BUDGET_PROVIDERS: readonly Provider[] = [
  { provide: OpenToBuyRepository, useClass: PrismaOpenToBuyRepository },
  { provide: SeasonPurchasesReader, useClass: PrismaSeasonPurchasesReader },
  { provide: BudgetAcceptances, useClass: PrismaBudgetAcceptances },
  { provide: SeasonBudgetGate, useClass: SeasonBudgetControl },
  SeasonSpendings,
  SetSeasonBudgetHandler,
  SetSeasonPlanRateHandler,
  GetSeasonBudgetHandler,
  GetOrderBudgetHandler,
  AcceptOrderBudgetHandler,
];

const FORECAST_PROVIDERS: readonly Provider[] = [
  { provide: SizeCurveRepository, useClass: PrismaSizeCurveRepository },
  { provide: SizeCurveReader, useClass: PrismaSizeCurveReader },
  { provide: PurchaseCoverageRepository, useClass: PrismaPurchaseCoverageRepository },
  { provide: PurchaseCoverageReader, useClass: PrismaPurchaseCoverageReader },
  { provide: DraftedPiecesReader, useClass: PrismaDraftedPiecesReader },
  SupplyPositions,
  SeasonPlanBoard,
  SalesForecasts,
  SetSizeCurveHandler,
  WithdrawSizeCurveHandler,
  SetPurchaseCoverageHandler,
  WithdrawPurchaseCoverageHandler,
  GetPlanningSettingsHandler,
  GetSalesPlanHandler,
  GetSellThroughHandler,
  ListForecastsHandler,
];

/**
 * **Les saisons, le budget, les prévisions et les propositions, câblés**
 * (`documentation/folie-shop/plan-stock.md`, § 10.3, § 10.3 bis).
 */
export const PLANNING_PROVIDERS: readonly Provider[] = [
  ...SEASON_PROVIDERS,
  ...BUDGET_PROVIDERS,
  ...FORECAST_PROVIDERS,
  { provide: SourcingReader, useClass: PrismaSourcingReader },
  { provide: PlanningLock, useClass: PrismaPlanningLock },
  PurchaseNeedsBoard,
  GetPurchaseProposalHandler,
  PurchaseOrderDrafter,
  DraftPurchaseProposalHandler,
];
