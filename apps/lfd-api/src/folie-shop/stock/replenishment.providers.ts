import type { Provider, Type } from "@nestjs/common";

import { DraftReplenishmentTransferHandler } from "./replenishment/application/draft-replenishment-transfer.js";
import { GetReplenishmentProposalHandler } from "./replenishment/application/get-replenishment-proposal.js";
import { ListReplenishmentRulesHandler } from "./replenishment/application/list-replenishment-rules.js";
import { ReplenishmentRuleBook } from "./replenishment/application/replenishment-rule-book.js";
import { SetProductReplenishmentHandler } from "./replenishment/application/set-product-replenishment.js";
import { SetReplenishmentRulesHandler } from "./replenishment/application/set-replenishment-rules.js";
import { WithdrawReplenishmentRulesHandler } from "./replenishment/application/withdraw-replenishment-rules.js";
import { ReplenishmentNeedsReader } from "./replenishment/domain/ports/replenishment-needs.reader.js";
import { ReplenishmentRuleReader } from "./replenishment/domain/ports/replenishment-rule.reader.js";
import { ReplenishmentRuleRepository } from "./replenishment/domain/ports/replenishment-rule.repository.js";
import { AdminReplenishmentProposalsController } from "./replenishment/http/admin-replenishment-proposals.controller.js";
import { AdminReplenishmentRulesController } from "./replenishment/http/admin-replenishment-rules.controller.js";
import { PrismaReplenishmentNeedsReader } from "./replenishment/infrastructure/prisma-replenishment-needs.reader.js";
import {
  PrismaReplenishmentRuleReader,
  PrismaReplenishmentRuleRepository,
} from "./replenishment/infrastructure/prisma-replenishment-rules.js";
import { StockGestureLock } from "./shared/domain/ports/stock-gesture-lock.js";
import { PrismaStockGestureLock } from "./shared/infrastructure/prisma-stock-gesture-lock.js";

export const REPLENISHMENT_CONTROLLERS: readonly Type[] = [
  AdminReplenishmentRulesController,
  AdminReplenishmentProposalsController,
];

/**
 * **Le réassort des points de vente, câblé**
 * (`documentation/folie-shop/plan-stock.md`, § 10.1). Un brouillon s'ouvre par
 * `TransferDrafter`, celui des transferts.
 */
export const REPLENISHMENT_PROVIDERS: readonly Provider[] = [
  { provide: StockGestureLock, useClass: PrismaStockGestureLock },
  { provide: ReplenishmentRuleRepository, useClass: PrismaReplenishmentRuleRepository },
  { provide: ReplenishmentRuleReader, useClass: PrismaReplenishmentRuleReader },
  { provide: ReplenishmentNeedsReader, useClass: PrismaReplenishmentNeedsReader },
  ReplenishmentRuleBook,
  SetReplenishmentRulesHandler,
  SetProductReplenishmentHandler,
  WithdrawReplenishmentRulesHandler,
  ListReplenishmentRulesHandler,
  GetReplenishmentProposalHandler,
  DraftReplenishmentTransferHandler,
];
