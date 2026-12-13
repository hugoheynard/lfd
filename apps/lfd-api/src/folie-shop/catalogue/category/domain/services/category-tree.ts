import type { CategoryNode, CategoryView } from "../ports/category.reader.js";

/**
 * Range des catégories à plat en arbre, dans l'ordre du menu : par rang, puis
 * par nom français (`plan-catalogue.md`, § 5.3).
 *
 * Une catégorie dont le parent n'est pas dans la liste — l'onglet « Archivées »
 * qui montre une branche archivée sous un parent en service — y devient une
 * racine ; elle garde son `parentId`, qui dit où elle était rangée.
 */
export function buildCategoryTree(views: readonly CategoryView[]): readonly CategoryNode[] {
  const present = new Set(views.map((view) => view.id));
  const byParent = new Map<string | null, CategoryView[]>();
  for (const view of views) {
    const key = view.parentId !== null && present.has(view.parentId) ? view.parentId : null;
    byParent.set(key, [...(byParent.get(key) ?? []), view]);
  }
  const grow = (parentId: string | null): readonly CategoryNode[] =>
    [...(byParent.get(parentId) ?? [])]
      .sort(menuOrder)
      .map((view) => ({ ...view, children: grow(view.id) }));
  return grow(null);
}

function menuOrder(a: CategoryView, b: CategoryView): number {
  // L'identifiant départage en dernier : rang et nom ne sont pas uniques, et
  // le menu ne doit pas suivre l'ordre où la base rend les lignes.
  return (
    a.rank - b.rank ||
    a.name.fr.localeCompare(b.name.fr, "fr") ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  );
}
