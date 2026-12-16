import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { VirtualKitsReader, type VirtualKitComponent } from "../../channels/virtual-kits.reader.js";
import type { KitRecipeSnapshot } from "../domain/entities/kit-recipe.js";
import { KitRecipeReader, type KitRecipeFilter } from "../domain/ports/kit-recipe.reader.js";
import { KIT_RECIPE_PARTS, toSnapshot } from "./kit-recipe.mapper.js";

@Injectable()
export class PrismaKitRecipeReader extends KitRecipeReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async list({
    status,
    mode,
    kitSkus,
    componentSkus,
  }: KitRecipeFilter): Promise<readonly KitRecipeSnapshot[]> {
    const rows = await this.prisma.folieShopStockKitRecipe.findMany({
      where: {
        ...(status === undefined ? {} : { status }),
        ...(mode === undefined ? {} : { mode }),
        ...(kitSkus === undefined ? {} : { kitRef: { in: [...kitSkus] } }),
        ...(componentSkus === undefined
          ? {}
          : { components: { some: { itemRef: { in: [...componentSkus] } } } }),
      },
      include: KIT_RECIPE_PARTS,
      orderBy: [{ kitRef: "asc" }, { declaredAt: "desc" }, { id: "desc" }],
    });
    return rows.map(toSnapshot);
  }

  async one(id: string): Promise<KitRecipeSnapshot | null> {
    const row = await this.prisma.folieShopStockKitRecipe.findUnique({
      where: { id },
      include: KIT_RECIPE_PARTS,
    });
    return row === null ? null : toSnapshot(row);
  }
}

/** La même lecture, réduite à ce que les autres gestes demandent : le contenu des kits virtuels. */
@Injectable()
export class RecipeVirtualKits extends VirtualKitsReader {
  constructor(private readonly recipes: KitRecipeReader) {
    super();
  }

  async among(
    skus: readonly string[],
  ): Promise<ReadonlyMap<string, readonly VirtualKitComponent[]>> {
    if (skus.length === 0) {
      return new Map();
    }
    const kits = await this.recipes.list({ status: "active", mode: "virtual", kitSkus: skus });
    return new Map(kits.map(({ kitSku, components }) => [kitSku, components]));
  }
}
