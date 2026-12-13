import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

import type { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import type { Journal } from "../../../../platform/journal/journal.js";
import { CATEGORY_SUBJECT } from "../domain/category-facts.js";
import type { Category } from "../domain/entities/category.js";
import {
  CategoryNotFoundError,
  ParentCategoryNotFoundError,
} from "../domain/errors/category-errors.js";
import type { CategoryLineage, CategoryParent } from "../domain/ports/category-lineage.js";
import type { CategoryTreeLock } from "../domain/ports/category-tree-lock.js";
import type { CategorySlugHolders } from "../domain/ports/category-slug-holders.js";
import type { CategoryRepository } from "../domain/ports/category.repository.js";
import { assertCategorySlugFree } from "../domain/services/category-slug.js";

/** La catégorie, ou 404 — une catégorie supprimée n'existe plus pour aucun geste. */
export async function requireCategory(
  categories: CategoryRepository,
  id: string,
): Promise<Category> {
  const category = await categories.load(id);
  if (category === null || category.status === "deleted") {
    throw new CategoryNotFoundError(id);
  }
  return category;
}

/**
 * Le parent désigné et ses ancêtres, ou `null` pour la racine. Un parent
 * supprimé ou archivé est rendu tel quel : c'est l'agrégat qui le refuse.
 *
 * @throws {ParentCategoryNotFoundError} l'identifiant ne désigne aucune catégorie.
 */
export async function requireParent(
  lineage: CategoryLineage,
  parentId: string | null,
): Promise<CategoryParent | null> {
  if (parentId === null) {
    return null;
  }
  const parent = await lineage.parentOf(parentId);
  if (parent === null) {
    throw new ParentCategoryNotFoundError(parentId);
  }
  return parent;
}

/**
 * Refuse l'adresse courante de la catégorie si une autre la tient ou l'a
 * tenue — le refus lisible, avant l'écriture. La contrainte de la base reste
 * le dernier mot pour deux saisies simultanées.
 */
export async function assertSlugFree(
  holders: CategorySlugHolders,
  category: Category,
): Promise<void> {
  assertCategorySlugFree(category.slug, await holders.holderOf(category.slug), category.id);
}

/**
 * Exécute un geste qui touche la forme de l'arbre dans UNE transaction, le
 * verrou de l'arbre pris en premier : les lectures de lignée, de contenus et
 * de parent qui suivent voient un arbre que personne d'autre ne change.
 */
export function underTreeLock<T>(
  uow: UnitOfWork,
  lock: CategoryTreeLock,
  work: () => Promise<T>,
): Promise<T> {
  return uow.run(async () => {
    await lock.acquire();
    return work();
  });
}

/** Les ports qu'un geste de la catégorie traverse pour écrire. */
export interface CategoryWriting {
  readonly categories: CategoryRepository;
  readonly journal: Journal;
  readonly uow: UnitOfWork;
}

/**
 * Enregistre la catégorie et inscrit son fait **dans la même transaction** :
 * une panne du journal annule le geste (`plan-catalogue.md`, § 6.1).
 */
export async function saveCategory(
  writing: CategoryWriting,
  category: Category,
  type: JournalFactType,
  details: Record<string, unknown> = {},
): Promise<void> {
  await writing.uow.run(async () => {
    await writing.categories.save(category);
    await writing.journal.append({
      type,
      subjectType: CATEGORY_SUBJECT,
      subjectId: category.id,
      payload: { subjectLabel: category.name.fr, ...details },
    });
  });
}
