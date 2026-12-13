import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { CategoryTreeLock } from "../../category/domain/ports/category-tree-lock.js";
import type { LocalizedInput } from "../../shared/domain/localized-text.js";
import { readAxesDeclaration, type AxesPayload } from "../application/axes-declaration.js";
import {
  NO_AXIS_LABELS,
  productFact,
  requireCategory,
  underCategoryLock,
  variantFact,
} from "../application/product-support.js";
import { Product } from "../domain/entities/product.js";
import { ProductAxisSources } from "../domain/ports/product-axis-sources.js";
import { ProductCategories } from "../domain/ports/product-categories.js";
import { ProductCodeAvailability } from "../domain/ports/product-code-availability.js";
import { ProductSlugHolders } from "../domain/ports/product-slug-holders.js";
import { ProductRepository } from "../domain/ports/product.repository.js";
import { PRODUCT_FACTS, VARIANT_FACTS } from "../domain/product-facts.js";
import { assertProductSlugFree } from "../domain/services/product-slug.js";
import { proposeProductCode } from "../domain/services/sku.js";

export interface DraftProductPayload {
  readonly name: LocalizedInput;
  readonly categoryId: string;
  /** Les axes dès la création ; absents, un produit sans axe et sa déclinaison unique. */
  readonly axes?: AxesPayload | undefined;
  /** L'adresse de sa page ; facultative au brouillon, exigée à la publication. */
  readonly slug?: string | undefined;
}

export class DraftProductCommand {
  constructor(
    readonly payload: DraftProductPayload,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/**
 * Crée un produit en brouillon et rend son identifiant : avec ses axes (il
 * naît sans déclinaison, la grille se génère ensuite), ou sans axe (il naît
 * avec sa déclinaison unique).
 *
 * Le verrou de l'arbre des catégories est pris en premier : la catégorie lue
 * ne peut pas être archivée avant que le produit y soit rangé. La racine des
 * SKU est cherchée libre avant l'écriture ; la base reste le dernier mot. Le
 * double clic est tenu par la clé d'intention, scellée dans la transaction.
 * Une adresse donnée doit être libre parmi celles de tous les produits,
 * anciennes et supprimés compris (§ 5.9).
 */
@CommandHandler(DraftProductCommand)
export class DraftProductHandler implements ICommandHandler<DraftProductCommand, string> {
  constructor(
    private readonly products: ProductRepository,
    private readonly categories: ProductCategories,
    private readonly codes: ProductCodeAvailability,
    private readonly sources: ProductAxisSources,
    private readonly lock: CategoryTreeLock,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly intents: OncePerIntent,
    private readonly slugs: ProductSlugHolders,
  ) {}

  execute(command: DraftProductCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "folie-shop.product.draft",
        subject: intentSubject("folie-shop-product", command.payload),
      },
      CREATED_ID_REPLAY,
      (seal) => this.draft(command.payload, seal),
    );
  }

  private draft(
    payload: DraftProductPayload,
    seal: (id: string) => Promise<void>,
  ): Promise<string> {
    const id = this.ids.next();
    const defaultVariantId = this.ids.next();
    return underCategoryLock(this.uow, this.lock, async () => {
      const category = await requireCategory(this.categories, payload.categoryId);
      const product = Product.draft({
        id,
        code: await proposeProductCode(id, this.codes),
        name: payload.name,
        category,
        axes:
          payload.axes === undefined
            ? null
            : await readAxesDeclaration(this.sources, this.ids, payload.axes),
        defaultVariantId,
        at: this.clock.now(),
        slug: payload.slug ?? null,
      });
      const { slug } = product.address;
      if (slug !== null) {
        assertProductSlugFree(slug, await this.slugs.holderOf(slug), product.id);
      }
      await this.products.save(product);
      await this.journal.appendAll([
        productFact(product, PRODUCT_FACTS.drafted, { code: product.code }),
        ...(slug === null
          ? []
          : [productFact(product, PRODUCT_FACTS.slugChanged, { from: null, to: slug })]),
        ...product.variants.map((variant) =>
          variantFact(product, variant, NO_AXIS_LABELS, VARIANT_FACTS.added),
        ),
      ]);
      await seal(product.id);
      return product.id;
    });
  }
}
