import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { StockGestureLock } from "../../shared/domain/ports/stock-gesture-lock.js";
import {
  kitContent,
  KitRecipe,
  type KitComponent,
  type KitMode,
} from "../domain/entities/kit-recipe.js";
import { KIT_FACTS, KIT_RECIPE_SUBJECT } from "../domain/kit-facts.js";
import { KitRecipeRepository } from "../domain/ports/kit-recipe.repository.js";
import { KitStandings } from "./kit-standing.js";

export interface DeclareKitRecipePayload {
  readonly kitSku: string;
  readonly mode: KitMode;
  readonly components: readonly KitComponent[];
}

export class DeclareKitRecipeCommand {
  constructor(
    readonly payload: DeclareKitRecipePayload,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/** Deux recettes déclarées ensemble pourraient s'emboîter : chacune attend l'autre. */
const RECIPES_LOCK = "kit_recipes";

/**
 * Déclare la recette d'un kit, et rend son identifiant (`plan-stock.md`,
 * § 7.5). Elle ne changera plus : un autre contenu est une autre recette.
 *
 * @throws {KitHoldsStockError} un kit virtuel dont l'article a des pièces, des
 *         réservations, une commande en route, un seuil ou un écart ouvert.
 */
@CommandHandler(DeclareKitRecipeCommand)
export class DeclareKitRecipeHandler implements ICommandHandler<DeclareKitRecipeCommand, string> {
  constructor(
    private readonly recipes: KitRecipeRepository,
    private readonly standings: KitStandings,
    private readonly lock: StockGestureLock,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly intents: OncePerIntent,
  ) {}

  execute({ payload, staffUserId, intentKey }: DeclareKitRecipeCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: staffUserId,
        key: intentKey,
        gesture: "folie-shop.kit-recipe.declare",
        subject: intentSubject("folie-shop-kit-recipe", payload),
      },
      CREATED_ID_REPLAY,
      (seal) =>
        this.uow.run(async () => {
          const id = await this.declare(payload);
          await seal(id);
          return id;
        }),
    );
  }

  private async declare(payload: DeclareKitRecipePayload): Promise<string> {
    const { kitSku, components } = kitContent(payload);
    const { mode } = payload;
    await this.lock.hold(RECIPES_LOCK);
    const recipe = KitRecipe.declare({
      ...{ id: this.ids.next(), kitSku, mode, components, at: this.clock.now() },
      standing: await this.standings.of(kitSku, mode, components),
    });
    await this.recipes.save(recipe);
    await this.journal.append({
      type: KIT_FACTS.recipeDeclared,
      subjectType: KIT_RECIPE_SUBJECT,
      subjectId: recipe.id,
      payload: {
        subjectLabel: kitSku,
        mode,
        components: components.map(({ sku, quantity }) => ({ sku, quantity })),
      },
    });
    return recipe.id;
  }
}
