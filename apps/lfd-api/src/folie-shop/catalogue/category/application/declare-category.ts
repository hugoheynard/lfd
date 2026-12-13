import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { Journal } from "../../../../platform/journal/journal.js";
import type { LocalizedInput } from "../../shared/domain/localized-text.js";
import { CATEGORY_FACTS, CATEGORY_SUBJECT } from "../domain/category-facts.js";
import { Category } from "../domain/entities/category.js";
import { CategoryLineage } from "../domain/ports/category-lineage.js";
import { CategoryTreeLock } from "../domain/ports/category-tree-lock.js";
import { CategorySlugHolders } from "../domain/ports/category-slug-holders.js";
import { CategoryRepository } from "../domain/ports/category.repository.js";
import type { CategoryTemplateInput } from "../domain/value-objects/category-template.js";
import { assertSlugFree, requireParent, underTreeLock } from "./category-support.js";

export interface DeclareCategoryPayload {
  readonly name: LocalizedInput;
  readonly parentId: string | null;
  readonly slug: string;
  readonly template: CategoryTemplateInput;
}

export class DeclareCategoryCommand {
  constructor(
    readonly payload: DeclareCategoryPayload,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/**
 * Déclare une catégorie, et rend son identifiant.
 *
 * Le parent est lu avec ses ancêtres et apporté à l'agrégat, qui refuse un
 * parent archivé ou supprimé ; l'adresse est vérifiée libre avant l'écriture.
 * Le double clic est tenu par la clé d'intention, scellée dans la transaction.
 * Le parent se lit sous le verrou de l'arbre, pris en premier dans cette
 * même transaction.
 */
@CommandHandler(DeclareCategoryCommand)
export class DeclareCategoryHandler implements ICommandHandler<DeclareCategoryCommand, string> {
  constructor(
    private readonly categories: CategoryRepository,
    private readonly lineage: CategoryLineage,
    private readonly slugs: CategorySlugHolders,
    private readonly lock: CategoryTreeLock,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly intents: OncePerIntent,
  ) {}

  execute(command: DeclareCategoryCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "folie-shop.category.declare",
        subject: intentSubject("folie-shop-category", command.payload),
      },
      CREATED_ID_REPLAY,
      (seal) => this.declare(command.payload, seal),
    );
  }

  private async declare(
    payload: DeclareCategoryPayload,
    seal: (id: string) => Promise<void>,
  ): Promise<string> {
    const id = this.ids.next();
    return underTreeLock(this.uow, this.lock, async () => {
      const category = Category.declare({
        id,
        name: payload.name,
        parent: await requireParent(this.lineage, payload.parentId),
        slug: payload.slug,
        template: payload.template,
      });
      await assertSlugFree(this.slugs, category);
      await this.categories.save(category);
      await this.journal.append({
        type: CATEGORY_FACTS.declared,
        subjectType: CATEGORY_SUBJECT,
        subjectId: category.id,
        payload: { subjectLabel: category.name.fr, slug: category.slug },
      });
      await seal(category.id);
      return category.id;
    });
  }
}
