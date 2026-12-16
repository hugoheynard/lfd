import { Injectable } from "@nestjs/common";

import { violatedConstraint } from "../../../../platform/database/json-columns.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { KitRecipe } from "../domain/entities/kit-recipe.js";
import { KitAlreadyHasRecipeError } from "../domain/errors/kit-errors.js";
import { KitRecipeRepository } from "../domain/ports/kit-recipe.repository.js";
import { KIT_RECIPE_PARTS, toSnapshot } from "./kit-recipe.mapper.js";

/** L'unicité partielle des recettes en service, par kit. */
const SINGLE_ACTIVE = "stock_kit_recipe_single_active";

/** Adaptateur Prisma : le contenu s'écrit une fois, seul l'archivage s'ajoute. */
@Injectable()
export class PrismaKitRecipeRepository extends KitRecipeRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(id: string): Promise<KitRecipe | null> {
    await this.prisma
      .$queryRaw`SELECT "id" FROM "folie_shop"."stock_kit_recipe" WHERE "id" = ${id} FOR UPDATE`;
    const row = await this.prisma.folieShopStockKitRecipe.findUnique({
      where: { id },
      include: KIT_RECIPE_PARTS,
    });
    return row === null ? null : KitRecipe.rehydrate(toSnapshot(row));
  }

  async save(recipe: KitRecipe): Promise<void> {
    const { components, kitSku, ...columns } = recipe.toPersistence();
    const { id, status, archivedAt } = columns;
    const known = await this.prisma.folieShopStockKitRecipe.count({ where: { id } });
    if (known > 0) {
      await this.prisma.folieShopStockKitRecipe.update({
        where: { id },
        data: { status, archivedAt },
      });
      return;
    }
    try {
      await this.prisma.folieShopStockKitRecipe.create({ data: { ...columns, kitRef: kitSku } });
    } catch (error: unknown) {
      if (violatedConstraint(error)?.includes(SINGLE_ACTIVE) === true) {
        throw new KitAlreadyHasRecipeError(kitSku);
      }
      throw error;
    }
    await this.prisma.folieShopStockKitRecipeComponent.createMany({
      data: components.map(({ sku, quantity }) => ({ recipeId: id, itemRef: sku, quantity })),
    });
  }
}
