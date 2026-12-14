import type { FolieShopCategoryNode } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import {
  flattenTree,
  knownAxes,
  parentOptions,
  subtreeIds,
  templateSummary,
} from './category-tree';

function node(id: string, children: FolieShopCategoryNode[] = []): FolieShopCategoryNode {
  return {
    id,
    name: { fr: id },
    parentId: null,
    slug: id,
    formerSlugs: [],
    rank: 0,
    template: { requiredAxes: [], requiresComposition: false, defaultParcel: null },
    seo: { title: null, description: null },
    status: 'active',
    children,
  };
}

const TREE = [node('Textile', [node('T-shirts', [node('Bébé')]), node('Sweats')]), node('Goodies')];

describe("l'arbre des catégories", () => {
  it('se déplie parent avant enfants, avec sa profondeur', () => {
    expect(flattenTree(TREE).map((row) => `${String(row.depth)}:${row.node.id}`)).toEqual([
      '0:Textile',
      '1:T-shirts',
      '2:Bébé',
      '1:Sweats',
      '0:Goodies',
    ]);
  });

  it('ne propose comme parent ni la catégorie ni ses descendantes', () => {
    const options = parentOptions(TREE, subtreeIds(TREE, 'T-shirts'));
    expect(options.map((option) => option.value)).toEqual(['Textile', 'Sweats', 'Goodies']);
    expect(options[1]?.label).toBe('— Sweats');
  });

  it('résume le gabarit dans l’ordre canonique, et ignore un axe inconnu', () => {
    expect(knownAxes(['colour', 'size', 'matière'])).toEqual(['size', 'colour']);
    expect(templateSummary(['colour', 'size'], true)).toBe('Taille, Couleur · composition');
    expect(templateSummary([], false)).toBe('Aucune exigence');
  });
});
