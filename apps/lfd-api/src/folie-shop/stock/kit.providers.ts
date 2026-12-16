import type { Provider, Type } from "@nestjs/common";

import { VirtualKitsReader } from "./channels/virtual-kits.reader.js";
import { ArchiveKitRecipeHandler } from "./kit/application/archive-kit-recipe.js";
import { AssembleKitHandler } from "./kit/application/assemble-kit.js";
import { DeclareKitRecipeHandler } from "./kit/application/declare-kit-recipe.js";
import { DisassembleKitHandler } from "./kit/application/disassemble-kit.js";
import { GetKitOrderHandler } from "./kit/application/get-kit-order.js";
import { GetKitOrderValueHandler } from "./kit/application/get-kit-order-value.js";
import { GetKitRecipeHandler } from "./kit/application/get-kit-recipe.js";
import { KitAssembler } from "./kit/application/kit-assembler.js";
import { KitStandings } from "./kit/application/kit-standing.js";
import { ListKitOrdersHandler } from "./kit/application/list-kit-orders.js";
import { ListKitRecipesHandler } from "./kit/application/list-kit-recipes.js";
import { KitHoldingsReader } from "./kit/domain/ports/kit-holdings.reader.js";
import { KitOrderReader } from "./kit/domain/ports/kit-order.reader.js";
import { KitOrderRepository } from "./kit/domain/ports/kit-order.repository.js";
import { KitRecipeReader } from "./kit/domain/ports/kit-recipe.reader.js";
import { KitRecipeRepository } from "./kit/domain/ports/kit-recipe.repository.js";
import { AdminKitOrderValuesController } from "./kit/http/admin-kit-order-values.controller.js";
import { AdminKitOrdersController } from "./kit/http/admin-kit-orders.controller.js";
import { AdminKitRecipesController } from "./kit/http/admin-kit-recipes.controller.js";
import { PrismaKitHoldingsReader } from "./kit/infrastructure/prisma-kit-holdings.reader.js";
import {
  PrismaKitOrderReader,
  PrismaKitOrderRepository,
} from "./kit/infrastructure/prisma-kit-orders.js";
import {
  PrismaKitRecipeReader,
  RecipeVirtualKits,
} from "./kit/infrastructure/prisma-kit-recipe.reader.js";
import { PrismaKitRecipeRepository } from "./kit/infrastructure/prisma-kit-recipe.repository.js";

export const KIT_CONTROLLERS: readonly Type[] = [
  AdminKitRecipesController,
  AdminKitOrdersController,
  AdminKitOrderValuesController,
];

/**
 * **Les kits, câblés** (`documentation/folie-shop/plan-stock.md`, § 7.5) :
 * leurs recettes, leurs assemblages, et la lecture que tout geste interroge
 * pour savoir si un SKU est un kit virtuel.
 */
export const KIT_PROVIDERS: readonly Provider[] = [
  { provide: KitRecipeRepository, useClass: PrismaKitRecipeRepository },
  { provide: KitRecipeReader, useClass: PrismaKitRecipeReader },
  { provide: VirtualKitsReader, useClass: RecipeVirtualKits },
  { provide: KitHoldingsReader, useClass: PrismaKitHoldingsReader },
  { provide: KitOrderRepository, useClass: PrismaKitOrderRepository },
  { provide: KitOrderReader, useClass: PrismaKitOrderReader },
  KitStandings,
  KitAssembler,
  DeclareKitRecipeHandler,
  ArchiveKitRecipeHandler,
  ListKitRecipesHandler,
  GetKitRecipeHandler,
  AssembleKitHandler,
  DisassembleKitHandler,
  ListKitOrdersHandler,
  GetKitOrderHandler,
  GetKitOrderValueHandler,
];
