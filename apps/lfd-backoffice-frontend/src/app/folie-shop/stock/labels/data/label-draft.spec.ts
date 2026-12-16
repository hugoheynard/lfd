import { describe, expect, it } from 'vitest';

import { RECEIPT } from '../../receiving/__tests__/receipt-fixture';
import { label } from '../__tests__/label-fixture';
import { goodPieces, LabelDraft, LABELS_MAX } from './label-draft';

describe('LabelDraft', () => {
  it('relire un article en ajoute une', () => {
    const draft = new LabelDraft();
    draft.add(label());
    draft.add(label());
    expect(draft.lines()).toHaveLength(1);
    expect(draft.total()).toBe(2);
    expect(draft.verdict()?.message).toContain('2 étiquettes');
    expect(draft.blockers()).toEqual([]);
  });

  it('dit ce qui retient l’impression', () => {
    const draft = new LabelDraft();
    expect(draft.blockers()).toEqual(['Ajoutez au moins un article.']);
    draft.fill([
      { label: label({ sku: 'FS-VIDE' }), quantity: null },
      { label: label({ sku: 'FS-INCONNU', article: null }), quantity: 1 },
      { label: label(), quantity: LABELS_MAX },
    ]);
    const blockers = draft.blockers().join(' ');
    expect(blockers).toContain('FS-VIDE');
    expect(blockers).toContain('ne connaît pas FS-INCONNU');
    expect(blockers).toContain('en plusieurs fois');
  });
});

describe('goodPieces', () => {
  it('additionne les pièces bonnes d’un article, hors commande comprises, sans les abîmées', () => {
    expect([...goodPieces(RECEIPT)]).toEqual([
      ['FS-A-M', 11],
      ['FS-B-S', 4],
      ['FS-X-L', 2],
    ]);
  });
});
