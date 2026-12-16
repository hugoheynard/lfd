import { describe, expect, it } from 'vitest';

import { named } from '../__tests__/kit-fixture';
import { COMPONENTS_MAX, KitRecipeDraft } from './kit-recipe-draft';

const article = (sku: string) => ({ sku, article: named(sku) });

describe('KitRecipeDraft', () => {
  it('le premier code est le kit, les suivants ses composants ; relire ajoute une pièce', () => {
    const draft = new KitRecipeDraft();
    expect(draft.blockers()).toHaveLength(2);
    for (const sku of ['FS-BOX', 'FS-MUG', 'FS-CAP', 'FS-MUG']) {
      draft.put(article(sku));
    }
    expect(draft.kit()?.sku).toBe('FS-BOX');
    expect(draft.components().map(({ sku, quantity }) => [sku, quantity])).toEqual([
      ['FS-MUG', 2],
      ['FS-CAP', 1],
    ]);
    expect(draft.blockers()).toEqual([]);
  });

  it('un kit ne se contient pas, ni d’un sens ni de l’autre', () => {
    const draft = new KitRecipeDraft();
    draft.put(article('FS-BOX'));
    draft.put(article('FS-BOX'));
    expect(draft.verdict()?.message).toContain('le kit lui-même');
    draft.put(article('FS-MUG'));
    draft.changeKit();
    draft.put(article('FS-MUG'));
    expect(draft.kit()).toBeNull();
    expect(draft.verdict()?.tone).toBe('refused');
  });

  it('une quantité vide ou trop grande retient la recette ; 50 composants au plus', () => {
    const draft = new KitRecipeDraft();
    draft.put(article('FS-BOX'));
    for (let rank = 0; rank <= COMPONENTS_MAX; rank += 1) {
      draft.put(article(`FS-${String(rank)}`));
    }
    expect(draft.components()).toHaveLength(COMPONENTS_MAX);
    draft.setQuantity('FS-3', null);
    expect(draft.blockers()[0]).toContain('FS-3');
    draft.setQuantity('FS-3', 1001);
    expect(draft.blockers()).toHaveLength(1);
    draft.remove('FS-3');
    expect(draft.blockers()).toEqual([]);
  });
});
