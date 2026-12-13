import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import {
  axisFactsOf,
  axisLabelsOf,
  changeProduct,
  variantFact,
} from "../application/product-support.js";
import { ProductAxisSources } from "../domain/ports/product-axis-sources.js";
import { ProductRepository } from "../domain/ports/product.repository.js";
import { PublicationCheck } from "../application/publication-support.js";
import { VARIANT_FACTS } from "../domain/product-facts.js";

export interface GenerateVariantsPayload {
  readonly sizeIds: readonly string[];
  readonly colourIds: readonly string[];
  readonly formatIds: readonly string[];
  /** Le prix commun TTC en centimes ; `null` : sans prix pour l'instant. */
  readonly priceCents: number | null;
}

export class GenerateVariantsCommand {
  constructor(
    readonly productId: string,
    readonly payload: GenerateVariantsPayload,
  ) {}
}

/**
 * **Génère la grille** en un geste (§ 5.4) et rend les identifiants créés :
 * le produit cartésien des valeurs choisies, seulement les combinaisons
 * absentes. Rejoué, le geste ne crée rien et n'écrit rien ; rejoué avec une
 * couleur de plus, il ne crée que les siennes. Un fait par déclinaison créée.
 */
@CommandHandler(GenerateVariantsCommand)
export class GenerateVariantsHandler implements ICommandHandler<
  GenerateVariantsCommand,
  readonly string[]
> {
  constructor(
    private readonly products: ProductRepository,
    private readonly sources: ProductAxisSources,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly publication: PublicationCheck,
  ) {}

  execute(command: GenerateVariantsCommand): Promise<readonly string[]> {
    const writing = {
      products: this.products,
      journal: this.journal,
      uow: this.uow,
      publication: this.publication,
    };
    const { payload } = command;
    return changeProduct(writing, command.productId, async (product) => {
      const facts = await axisFactsOf(this.sources, product, payload.colourIds);
      const created = product.generateVariants(
        {
          sizeIds: payload.sizeIds,
          colourIds: payload.colourIds,
          formatIds: payload.formatIds,
          priceCents: payload.priceCents,
          facts,
          at: this.clock.now(),
        },
        () => this.ids.next(),
      );
      return {
        facts: created.map((variant) =>
          variantFact(product, variant, axisLabelsOf(facts), VARIANT_FACTS.added),
        ),
        result: created.map((variant) => variant.id),
      };
    });
  }
}
