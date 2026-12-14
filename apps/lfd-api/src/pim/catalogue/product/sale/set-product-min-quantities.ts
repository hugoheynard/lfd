import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import type { WriteTicket } from "../../../../platform/journal/scoped-journal.js";
import { PIM_EVENTS, PimJournal } from "../../../journal/pim-journal.js";
import { CatalogEmitter } from "../../../shared/catalog-emitter.js";
import type { Product } from "../domain/entities/product.js";
import type { VariantSnapshot } from "../domain/entities/variant.js";
import { VariantNotFoundError } from "../domain/errors/product-errors.js";
import { ProductRepository } from "../domain/ports/product.repository.js";
import { minQuantities, type MinQuantities } from "../domain/value-objects/min-quantities.js";
import {
  NO_ORDER_MULTIPLES,
  orderMultiples,
  sameOrderMultiples,
  type OrderMultiples,
} from "../domain/value-objects/order-multiples.js";
import { namedVariant, requireProduct } from "../shared/product-support.js";

export class SetProductMinQuantitiesCommand {
  constructor(
    readonly productId: string,
    readonly variantId: string,
    /** Le minimum pro et le minimum public, ou `"follow"` : elle suit le défaut. */
    readonly minQuantities: MinQuantities | "follow",
    /**
     * Les multiples de commande (`plan-multiple-de-commande.md`), jugés avec
     * les minimums. Absents = inchangés ; ignorés avec `"follow"`.
     */
    readonly orderMultiples?: OrderMultiples,
  ) {}
}

/**
 * Ce que le journal garde d'un côté du geste — les minimums PROPRES, et le
 * drapeau. Les multiples à côté, sous leur propre clé.
 */
interface MinQuantityState extends MinQuantities {
  readonly followsDefault: boolean;
}

interface CommerceOptionsState {
  readonly minQuantities: MinQuantityState;
  readonly orderMultiples: OrderMultiples;
}

/**
 * **Pose la quantité minimale d'achat d'une déclinaison** — et son multiple
 * de commande —, ou la fait suivre le défaut
 * (`documentation/catalogue/plan-quantite-minimale.md`, M1 ;
 * `plan-multiple-de-commande.md`, X1 : un seul geste, pour que l'accord du
 * minimum et du multiple se juge sur une écriture).
 *
 * Sa propre route, hors de « Tout enregistrer », comme l'audience : les
 * minimums s'enregistrent au geste. Les refus sont au domaine — quantité sous
 * 2, défaut qui se suivrait, déclinaison au poids, minimum hors du multiple. Le catalogue réémet la
 * fiche, qui porte les minimums EFFECTIFS au commerce.
 */
@CommandHandler(SetProductMinQuantitiesCommand)
export class SetProductMinQuantitiesHandler implements ICommandHandler<
  SetProductMinQuantitiesCommand,
  void
> {
  constructor(
    private readonly products: ProductRepository,
    private readonly journal: PimJournal,
    private readonly uow: UnitOfWork,
    private readonly emitter: CatalogEmitter,
  ) {}

  async execute(command: SetProductMinQuantitiesCommand): Promise<void> {
    const product = await requireProduct(this.products, command.productId);
    const next =
      command.minQuantities === "follow" ? "follow" : minQuantities(command.minQuantities);
    const multiples =
      command.orderMultiples === undefined ? undefined : orderMultiples(command.orderMultiples);
    const before = stateOf(ownVariant(product, command.variantId));
    const changed = product.changeMinQuantities(command.variantId, next, multiples);
    await this.uow.run(async () => {
      const ticket = await this.journalize(product, command.variantId, before, changed);
      await this.products.save(product, ticket);
      await this.emitter.emitProducts([command.productId]);
    });
  }

  private async journalize(
    product: Product,
    variantId: string,
    before: CommerceOptionsState,
    changed: boolean,
  ): Promise<WriteTicket> {
    if (!changed) {
      return this.journal.untraced("quantité minimale de la déclinaison inchangée");
    }
    const after = stateOf(ownVariant(product, variantId));
    const snapshot = product.snapshot();
    return this.journal.trace({
      type: PIM_EVENTS.productMinQuantitiesChanged,
      subjectType: "product",
      subjectId: product.id,
      payload: {
        subjectLabel: snapshot.name.fr,
        variant: namedVariant(snapshot, variantId),
        minQuantities: { from: before.minQuantities, to: after.minQuantities },
        // Les multiples, seulement quand ils bougent : un geste sur les seuls
        // minimums garde la forme du fait d'avant eux.
        ...(sameOrderMultiples(before.orderMultiples, after.orderMultiples)
          ? {}
          : { orderMultiples: { from: before.orderMultiples, to: after.orderMultiples } }),
      },
    });
  }
}

/**
 * La déclinaison telle qu'elle PORTE ses minimums — l'instantané de persistance,
 * non résolu : le journal dit ce qui a été écrit, pas ce que l'héritage sert.
 */
function ownVariant(product: Product, variantId: string): VariantSnapshot {
  const own = product.persistenceSnapshot().variants.find((variant) => variant.id === variantId);
  if (own === undefined) {
    throw new VariantNotFoundError(product.id, variantId);
  }
  return own;
}

function stateOf(variant: VariantSnapshot): CommerceOptionsState {
  return {
    minQuantities: { followsDefault: variant.minQuantityFollowsDefault, ...variant.minQuantities },
    orderMultiples: variant.orderMultiples ?? NO_ORDER_MULTIPLES,
  };
}
