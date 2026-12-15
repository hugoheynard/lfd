import type { AdjustmentDraftView } from '@lfd/contracts';
import { describe, expect, it } from 'vitest';

import { takeOverOldDrafts, takenOverSentence } from './delivered-review-takeover';
import type { HandedOverArticle } from './handed-over-note';

const ARTICLES: readonly HandedOverArticle[] = [
  { sku: 'CRO-1', productName: 'Croissant', saleUnit: 'piece', ordered: 40, handedOver: 40 },
  { sku: 'NOI-1', productName: 'Pain aux noix', saleUnit: 'piece', ordered: 6, handedOver: 6 },
];

const view = <P>(id: string, payload: P): AdjustmentDraftView<P> => ({
  id,
  revision: 3,
  payload,
  noteChanged: false,
  updatedAt: '2026-12-12T09:00:00.000Z',
  updatedByStaffId: 'stf_1',
});

const NONE = { correction: null, substitution: null, supplement: null };

describe('takeOverOldDrafts', () => {
  it('aucun ancien brouillon : rien à reprendre', () => {
    expect(takeOverOldDrafts(NONE, ARTICLES, 1)).toBeNull();
  });

  it('fusionne le livré, le remplacement et les articles en plus ; un seul motif devient le commun', () => {
    const taken = takeOverOldDrafts(
      {
        correction: view('c', {
          changes: [{ sku: 'CRO-1', quantity: 36 }],
          reasonCode: 'shortfall_not_declared' as const,
        }),
        substitution: view('s', {
          lines: [
            {
              replaced: { sku: 'NOI-1', quantity: 6 },
              replacement: { sku: 'CER-1', quantity: 6, saleUnit: 'piece' as const },
            },
          ],
          pricing: 'as_ordered' as const,
        }),
        supplement: view('x', { lines: [{ sku: 'CHA-1', quantity: 3 }] }),
      },
      ARTICLES,
      1,
    );
    expect(taken?.state.rows).toEqual([
      { sku: 'CRO-1', delivered: 36, reason: null, replacement: null, gestures: [] },
      {
        sku: 'NOI-1',
        // Le parti reste celui du bon : le front ne déduit pas les manquants.
        delivered: 6,
        reason: null,
        replacement: {
          replacedQuantity: 6,
          // Un ancien remplacement reprenait l'article d'origine.
          originalKept: false,
          replacementSku: 'CER-1',
          replacementUnit: 'piece',
          replacementQuantity: 6,
          pricing: 'as_ordered',
        },
        gestures: [],
      },
    ]);
    expect(taken?.state.extras).toEqual([
      { key: 1, sku: 'CHA-1', unit: 'piece', quantity: 3, reason: null },
    ]);
    expect(taken?.state.reasonCode).toBe('shortfall_not_declared');
    expect(taken?.takenOver.map((draft) => draft.gesture)).toEqual([
      'delivered_correction',
      'substitution',
      'supplement',
    ]);
  });

  it('des motifs différents : le premier est commun, les autres parts portent le leur', () => {
    const taken = takeOverOldDrafts(
      {
        ...NONE,
        correction: view('c', {
          changes: [{ sku: 'CRO-1', quantity: 36 }],
          reasonCode: 'shortfall_not_declared' as const,
        }),
        supplement: view('x', {
          lines: [{ sku: 'CHA-1', quantity: 3 }],
          reasonCode: 'surplus_not_declared' as const,
        }),
      },
      ARTICLES,
      1,
    );
    expect(taken?.state.reasonCode).toBe('shortfall_not_declared');
    expect(taken?.state.extras[0]?.reason).toEqual({ code: 'surplus_not_declared', text: '' });
  });

  it('un article qui n’est plus sur le bon est nommé, pas repris', () => {
    const taken = takeOverOldDrafts(
      { ...NONE, correction: view('c', { changes: [{ sku: 'OLD-1', quantity: 1 }] }) },
      ARTICLES,
      1,
    );
    expect(taken?.dropped).toEqual(['OLD-1']);
  });

  it('dit le geste et la date du brouillon repris', () => {
    expect(
      takenOverSentence({
        id: 'c',
        revision: 1,
        gesture: 'delivered_correction',
        updatedAt: '2026-12-12T09:00:00.000Z',
      }),
    ).toContain('Repris du brouillon « Livré corrigé » du 12 décembre');
  });
});
