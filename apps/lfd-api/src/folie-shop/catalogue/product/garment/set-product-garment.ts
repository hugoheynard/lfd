import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { changed, changeProduct, productFact } from "../application/product-support.js";
import type { GarmentSheet } from "../domain/entities/product-presentation.js";
import { ProductRepository } from "../domain/ports/product.repository.js";
import { PublicationCheck } from "../application/publication-support.js";
import { PRODUCT_FACTS } from "../domain/product-facts.js";
import { CareInstructions } from "../domain/value-objects/care-instructions.js";
import { Composition, type CompositionLineInput } from "../domain/value-objects/composition.js";
import { Traceability, type TraceabilityInput } from "../domain/value-objects/traceability.js";

export class SetProductGarmentCommand {
  constructor(
    readonly productId: string,
    /** `null` : pas encore dite. */
    readonly composition: readonly CompositionLineInput[] | null,
    /** Vide : rien de dit. */
    readonly careInstructions: readonly string[],
    /** `null` : rien de dit ; chaque champ facultatif. */
    readonly traceability: TraceabilityInput | null,
  ) {}
}

/**
 * Pose la **fiche textile** d'un produit — composition, entretien,
 * traçabilité (`plan-catalogue.md`, § 5.4, § 5.5) — en une fois : c'est
 * l'étiquette entière qu'on recopie. Chaque partie est jugée par son value
 * object avant d'ouvrir le produit ; la même fiche renvoyée ne s'écrit pas.
 *
 * Le fait porte l'étiquette en clair, figée à l'écriture (§ 6) : les codes
 * ET leurs libellés français, les pays par code ET par nom.
 */
@CommandHandler(SetProductGarmentCommand)
export class SetProductGarmentHandler implements ICommandHandler<SetProductGarmentCommand, void> {
  constructor(
    private readonly products: ProductRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly publication: PublicationCheck,
  ) {}

  async execute(command: SetProductGarmentCommand): Promise<void> {
    const sheet: GarmentSheet = {
      composition: command.composition === null ? null : Composition.of(command.composition),
      care: CareInstructions.of(command.careInstructions),
      traceability: command.traceability === null ? null : Traceability.of(command.traceability),
    };
    const writing = {
      products: this.products,
      journal: this.journal,
      uow: this.uow,
      publication: this.publication,
    };
    await changeProduct(writing, command.productId, (product) => {
      if (!product.presentation.setGarment(sheet)) {
        return changed([]);
      }
      return changed([productFact(product, PRODUCT_FACTS.garmentChanged, garmentDetails(sheet))]);
    });
  }
}

/** Ce que le fait dit de la fiche : codes et libellés, `null` pour ce qui n'est pas dit. */
export function garmentDetails(sheet: GarmentSheet): Record<string, unknown> {
  const { composition, care, traceability: trace } = sheet;
  return {
    composition: composition?.label ?? null,
    fibres: composition?.lines.map((line) => line.fibre) ?? [],
    percents: composition?.lines.map((line) => line.percent) ?? [],
    careInstructions: [...care.symbols],
    care: [...care.labels],
    weavingCountry: trace?.weavingCountry?.value ?? null,
    weavingCountryName: trace?.weavingCountry?.name ?? null,
    dyeingCountry: trace?.dyeingCountry?.value ?? null,
    dyeingCountryName: trace?.dyeingCountry?.name ?? null,
    makingCountry: trace?.makingCountry?.value ?? null,
    makingCountryName: trace?.makingCountry?.name ?? null,
    recycledPercent: trace?.recycledPercent ?? null,
  };
}
