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

export interface AddVariantPayload {
  readonly sizeId: string | null;
  readonly colourId: string | null;
  readonly formatId: string | null;
  /** TTC en centimes ; `null` : sans prix pour l'instant. */
  readonly priceCents: number | null;
}

export class AddVariantCommand {
  constructor(
    readonly productId: string,
    readonly payload: AddVariantPayload,
  ) {}
}

/**
 * Ajoute UNE déclinaison et rend son identifiant. Les faits du référentiel
 * (la grille du produit, ses couleurs) sont lus et apportés au produit, qui
 * refuse une combinaison tenue ou une valeur d'axe hors d'usage. Rejouée, la
 * requête bute sur sa propre combinaison (409) : rien de plus ne s'écrit.
 */
@CommandHandler(AddVariantCommand)
export class AddVariantHandler implements ICommandHandler<AddVariantCommand, string> {
  constructor(
    private readonly products: ProductRepository,
    private readonly sources: ProductAxisSources,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly publication: PublicationCheck,
  ) {}

  execute(command: AddVariantCommand): Promise<string> {
    const writing = {
      products: this.products,
      journal: this.journal,
      uow: this.uow,
      publication: this.publication,
    };
    const { sizeId, colourId, formatId, priceCents } = command.payload;
    return changeProduct(writing, command.productId, async (product) => {
      const facts = await axisFactsOf(this.sources, product, listOf(colourId));
      const variant = product.addVariant(this.ids.next(), {
        sizeIds: listOf(sizeId),
        colourIds: listOf(colourId),
        formatIds: listOf(formatId),
        priceCents,
        facts,
        at: this.clock.now(),
      });
      return {
        facts: [variantFact(product, variant, axisLabelsOf(facts), VARIANT_FACTS.added)],
        result: variant.id,
      };
    });
  }
}

function listOf(value: string | null): readonly string[] {
  return value === null ? [] : [value];
}
