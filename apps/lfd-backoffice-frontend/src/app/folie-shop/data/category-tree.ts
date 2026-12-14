import {
  FOLIE_SHOP_VARIANT_AXES,
  type FolieShopCategoryNode,
  type FolieShopVariantAxis,
} from '@lfd/backoffice-contracts';
import type { FoldSelectOption } from 'fold-ng';

/** Une catégorie de l'arbre, à plat, avec sa profondeur (0 = racine). */
export interface CategoryRow {
  readonly node: FolieShopCategoryNode;
  readonly depth: number;
}

/** L'arbre déplié dans l'ordre de lecture : chaque parent avant ses enfants. */
export function flattenTree(nodes: readonly FolieShopCategoryNode[], depth = 0): CategoryRow[] {
  return nodes.flatMap((node) => [{ node, depth }, ...flattenTree(node.children, depth + 1)]);
}

/** La catégorie `id` et toutes ses descendantes : aucune ne peut devenir son parent. */
export function subtreeIds(
  nodes: readonly FolieShopCategoryNode[],
  id: string,
): ReadonlySet<string> {
  const root = flattenTree(nodes).find((row) => row.node.id === id)?.node;
  if (root === undefined) {
    return new Set([id]);
  }
  return new Set(flattenTree([root]).map((row) => row.node.id));
}

/**
 * Les parents proposés : l'arbre en service, indenté par un tiret par niveau,
 * sans la catégorie elle-même ni ses descendantes (le domaine refuse le
 * cycle ; l'écran ne le propose pas).
 */
export function parentOptions(
  nodes: readonly FolieShopCategoryNode[],
  excluded: ReadonlySet<string> = new Set(),
): FoldSelectOption<string>[] {
  return flattenTree(nodes)
    .filter((row) => !excluded.has(row.node.id))
    .map((row) => ({ value: row.node.id, label: `${'— '.repeat(row.depth)}${row.node.name.fr}` }));
}

export const AXIS_LABELS: Readonly<Record<FolieShopVariantAxis, string>> = {
  size: 'Taille',
  colour: 'Couleur',
  format: 'Format',
};

/** Les axes connus, dans l'ordre canonique ; un axe inconnu de l'écran est ignoré. */
export function knownAxes(axes: readonly string[]): FolieShopVariantAxis[] {
  return FOLIE_SHOP_VARIANT_AXES.filter((axis) => axes.includes(axis));
}

/** Le gabarit en une ligne : « Taille, Couleur · composition », ou « Aucune exigence ». */
export function templateSummary(axes: readonly string[], requiresComposition: boolean): string {
  const parts = knownAxes(axes).map((axis) => AXIS_LABELS[axis]);
  const head = parts.length === 0 ? '' : parts.join(', ');
  const tail = requiresComposition ? 'composition' : '';
  const line = [head, tail].filter((part) => part !== '').join(' · ');
  return line === '' ? 'Aucune exigence' : line;
}
