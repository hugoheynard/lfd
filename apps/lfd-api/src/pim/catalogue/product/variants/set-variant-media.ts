import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { UuidGenerator } from "../../../../platform/id/uuid-generator.js";
import { DurablePublisher } from "../../../../platform/outbox/durable-publisher.js";
import { PIM_EVENTS, PimJournal } from "../../../journal/pim-journal.js";
import { CatalogEmitter } from "../../../shared/catalog-emitter.js";
import { EditorialReader } from "../domain/ports/editorial-reader.js";
import { ProductRepository } from "../domain/ports/product.repository.js";
import { VariantVisualsReader } from "../domain/ports/variant-visuals.reader.js";
import {
  VariantVisualsRepository,
  type VariantVisualUrls,
} from "../domain/ports/variant-visuals.repository.js";
import { VARIANT_MEDIA_ROLES } from "../domain/services/variant-visuals.js";
import { announceProductMedia } from "../media/product-media-announcement.js";
import { namedVariant, requireProduct } from "../shared/product-support.js";

export class SetVariantMediaCommand {
  constructor(
    readonly productId: string,
    readonly variantId: string,
    /** `null` = la déclinaison suit la fiche pour cet usage. */
    readonly visuals: VariantVisualUrls,
  ) {}
}

/**
 * **Pose les photos propres d'une déclinaison**, ou la rend à sa fiche
 * (`documentation/catalogue/les-declinaisons.md`, « Les photos »).
 *
 * Émet les DEUX faits qui portent des photos, dans la même unité de travail :
 * ils écrivent les mêmes colonnes en boutique, et n'en émettre qu'un laisserait
 * l'autre remettre la photo d'avant. Rejouée sans changement, la commande
 * n'écrit et n'émet rien.
 */
@CommandHandler(SetVariantMediaCommand)
export class SetVariantMediaHandler implements ICommandHandler<SetVariantMediaCommand, void> {
  constructor(
    private readonly products: ProductRepository,
    private readonly visuals: VariantVisualsRepository,
    private readonly variants: VariantVisualsReader,
    private readonly readers: EditorialReader,
    private readonly journal: PimJournal,
    private readonly durable: DurablePublisher,
    private readonly ids: UuidGenerator,
    private readonly uow: UnitOfWork,
    private readonly emitter: CatalogEmitter,
  ) {}

  async execute(command: SetVariantMediaCommand): Promise<void> {
    const { productId, variantId, visuals: after } = command;
    const product = await requireProduct(this.products, productId);
    const variant = namedVariant(product.snapshot(), variantId);
    product.requireEditable("replace_media");
    const before = await this.current(productId, variantId);
    if (VARIANT_MEDIA_ROLES.every((role) => before[role] === after[role])) {
      return;
    }
    await this.uow.run(async () => {
      const ticket = await this.journal.trace({
        type: PIM_EVENTS.variantMediaSaved,
        subjectType: "product",
        subjectId: productId,
        payload: {
          subjectLabel: product.snapshot().name.fr,
          variant,
          visuals: { from: before, to: { hero: after.hero, thumbnail: after.thumbnail } },
        },
      });
      await this.visuals.replace(variantId, after, ticket);
      await announceProductMedia(
        { readers: this.readers, variants: this.variants, durable: this.durable, ids: this.ids },
        productId,
      );
      await this.emitter.emitProducts([productId]);
    });
  }

  private async current(productId: string, variantId: string): Promise<VariantVisualUrls> {
    const own = (await this.variants.ofProducts([productId])).find(
      (entry) => entry.variantId === variantId,
    );
    return {
      hero: own?.visuals.hero?.url ?? null,
      thumbnail: own?.visuals.thumbnail?.url ?? null,
    };
  }
}
