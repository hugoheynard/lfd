import { CategoryCycleError, ParentCategoryNotActiveError } from "../errors/category-errors.js";
import type { CategoryParent } from "../ports/category-lineage.js";

/**
 * Refuse un parent qui n'est pas en service : une catégorie rangée sous une
 * catégorie archivée ou supprimée disparaîtrait du menu avec elle.
 *
 * @throws {ParentCategoryNotActiveError}
 */
export function assertParentActive(parent: CategoryParent): void {
  if (parent.status !== "active") {
    throw new ParentCategoryNotActiveError(parent.name, parent.status);
  }
}

/**
 * Refuse de ranger une catégorie sous elle-même ou sous l'une de ses
 * descendantes — c'est-à-dire si elle figure parmi les ancêtres du parent.
 *
 * @throws {CategoryCycleError}
 */
export function assertNoCycle(
  self: { readonly id: string; readonly name: string },
  parent: CategoryParent,
): void {
  if (parent.id === self.id) {
    throw new CategoryCycleError(self.name, null);
  }
  if (parent.ancestorIds.includes(self.id)) {
    throw new CategoryCycleError(self.name, parent.name);
  }
}
