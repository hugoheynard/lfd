import type { Provider, Type } from "@nestjs/common";

import { FindArticlesByCodeHandler } from "./article/application/find-articles-by-code.js";
import { GetArticleLabelsHandler } from "./article/application/get-article-labels.js";
import { AdminStockArticlesController } from "./article/http/admin-stock-articles.controller.js";
import { CountFollowUp } from "./cycle-count/application/count-follow-up.js";
import { CycleCountBoard } from "./cycle-count/application/cycle-count-board.js";
import { GetCountCadenceHandler } from "./cycle-count/application/get-count-cadence.js";
import { GetCycleCountListHandler } from "./cycle-count/application/get-cycle-count-list.js";
import { OpenCycleCountHandler } from "./cycle-count/application/open-cycle-count.js";
import { SetCountCadenceHandler } from "./cycle-count/application/set-count-cadence.js";
import { CountCadenceRepository } from "./cycle-count/domain/ports/count-cadence.repository.js";
import { LastCounts } from "./cycle-count/domain/ports/last-counts.js";
import { OpenCountScopes } from "./cycle-count/domain/ports/open-count-scopes.js";
import { AdminCycleCountsController } from "./cycle-count/http/admin-cycle-counts.controller.js";
import { PrismaCountCadenceRepository } from "./cycle-count/infrastructure/prisma-count-cadence.repository.js";
import { PrismaLastCounts } from "./cycle-count/infrastructure/prisma-last-counts.js";
import { PrismaOpenCountScopes } from "./cycle-count/infrastructure/prisma-open-count-scopes.js";
import { RaiseStockDoubtHandler } from "./doubt/application/raise-stock-doubt.js";
import { StockDoubtRepository } from "./doubt/domain/ports/stock-doubt.repository.js";
import { AdminStockDoubtsController } from "./doubt/http/admin-stock-doubts.controller.js";
import { PrismaStockDoubtRepository } from "./doubt/infrastructure/prisma-stock-doubt.repository.js";

export const CYCLE_COUNT_CONTROLLERS: readonly Type[] = [
  AdminCycleCountsController,
  AdminStockDoubtsController,
  AdminStockArticlesController,
];

/**
 * **L'inventaire tournant, les étagères douteuses, la lecture d'un code et
 * l'étiquette d'un article, câblés** (`documentation/folie-shop/plan-stock.md`, § 6, § 10.4).
 * `CountFollowUp` est ce que la validation d'un inventaire appelle.
 */
export const CYCLE_COUNT_PROVIDERS: readonly Provider[] = [
  { provide: CountCadenceRepository, useClass: PrismaCountCadenceRepository },
  { provide: LastCounts, useClass: PrismaLastCounts },
  { provide: OpenCountScopes, useClass: PrismaOpenCountScopes },
  { provide: StockDoubtRepository, useClass: PrismaStockDoubtRepository },
  CountFollowUp,
  CycleCountBoard,
  GetCycleCountListHandler,
  OpenCycleCountHandler,
  GetCountCadenceHandler,
  SetCountCadenceHandler,
  RaiseStockDoubtHandler,
  FindArticlesByCodeHandler,
  GetArticleLabelsHandler,
];
