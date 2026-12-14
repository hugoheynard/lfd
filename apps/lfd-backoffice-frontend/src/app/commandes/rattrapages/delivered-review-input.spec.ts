import { describe, expect, it } from 'vitest';

import { draftPayloadOf, inputOfDraft } from './delivered-review-draft';
import {
  closeReplacement,
  initialRows,
  openReplacement,
  reasonsComplete,
  reviewInputOf,
  hasTakenBack,
  reviewSummary,
  setOriginalKept,
  setReplacedQuantity,
  type ReviewInputState,
  type ReviewRowInput,
} from './delivered-review-input';
import type { HandedOverArticle } from './handed-over-note';

const ARTICLES: readonly HandedOverArticle[] = [
  { sku: 'CRO-1', productName: 'Croissant', saleUnit: 'piece', ordered: 40, handedOver: 40 },
  { sku: 'NOI-1', productName: 'Pain aux noix', saleUnit: 'piece', ordered: 6, handedOver: 6 },
];

const base = (change: Partial<ReviewInputState> = {}): ReviewInputState => ({
  rows: initialRows(ARTICLES),
  extras: [],
  pricing: null,
  reasonCode: 'shortfall_not_declared',
  reason: '',
  ...change,
});

describe('delivered-review-input', () => {
  it('ne dit rien tant qu’aucune ligne ne change', () => {
    expect(reviewInputOf(base(), ARTICLES, false)).toBeNull();
  });

  it('« Remplacer » prend le livré de la ligne, « Annuler » le lui rend', () => {
    const [, noix] = initialRows(ARTICLES);
    const opened = openReplacement(noix!);
    expect(opened.delivered).toBe(0);
    expect(opened.replacement?.replacedQuantity).toBe(6);
    expect(closeReplacement(opened).delivered).toBe(6);
  });

  it('change la quantité remplacée à livré corrigé constant', () => {
    const opened = openReplacement(initialRows(ARTICLES)[1]!);
    const partial = setReplacedQuantity(opened, 4);
    expect(partial.delivered).toBe(2);
    expect(setReplacedQuantity(partial, 99).replacement?.replacedQuantity).toBe(6);
  });

  it('envoie le livré corrigé, remplacé compris, et exige le prix des remplaçants', () => {
    const opened = {
      ...setReplacedQuantity(openReplacement(initialRows(ARTICLES)[1]!), 6),
      delivered: 0,
    };
    const rows = [
      { ...initialRows(ARTICLES)[0]!, delivered: 36 },
      {
        ...opened,
        replacement: { ...opened.replacement!, replacementSku: 'CER-1', replacementQuantity: 6 },
      },
    ];
    expect(reviewInputOf(base({ rows }), ARTICLES, false)).toBeNull();
    const input = reviewInputOf(base({ rows, pricing: 'as_ordered' }), ARTICLES, false);
    expect(input).toEqual({
      corrections: [{ sku: 'CRO-1', delivered: 36, reason: null }],
      replacements: [
        {
          replacedSku: 'NOI-1',
          replacedQuantity: 6,
          replacementSku: 'CER-1',
          replacementQuantity: 6,
          replacementSaleUnit: 'piece',
          originalKept: false,
          reason: null,
        },
      ],
      extras: [],
      replacementPricing: 'as_ordered',
    });
    expect(reviewSummary(input)).toBe('1 livré corrigé · 1 remplacement');
  });

  it('refuse un livré au-delà du commandé', () => {
    const rows = [{ ...initialRows(ARTICLES)[0]!, delivered: 41 }, initialRows(ARTICLES)[1]!];
    expect(reviewInputOf(base({ rows }), ARTICLES, false)).toBeNull();
  });

  it('verrouillé, n’envoie que les articles en plus', () => {
    const rows = [{ ...initialRows(ARTICLES)[0]!, delivered: 36 }, initialRows(ARTICLES)[1]!];
    const extras = [{ key: 1, sku: 'CHA-1', unit: 'piece' as const, quantity: 3, reason: null }];
    expect(reviewInputOf(base({ rows, extras }), ARTICLES, true)).toEqual({
      corrections: [],
      replacements: [],
      extras: [{ sku: 'CHA-1', quantity: 3, saleUnit: 'piece', reason: null }],
      replacementPricing: null,
    });
  });

  it('un motif propre « Autre » sans texte n’est pas complet', () => {
    const rows = [
      { ...initialRows(ARTICLES)[0]!, delivered: 36, reason: { code: 'other' as const, text: '' } },
      initialRows(ARTICLES)[1]!,
    ];
    expect(reasonsComplete(base({ rows }))).toBe(false);
    expect(reasonsComplete(base())).toBe(true);
  });

  it('le brouillon garde les seuls écarts, et se rejoue à l’identique', () => {
    const opened = openReplacement(initialRows(ARTICLES)[1]!);
    const state = base({
      rows: [
        { ...initialRows(ARTICLES)[0]!, delivered: 36 },
        { ...opened, replacement: { ...opened.replacement!, replacementSku: 'CER-1' } },
      ],
      pricing: 'replacement',
    });
    const payload = draftPayloadOf(state, ARTICLES);
    expect(payload.corrections).toEqual([{ sku: 'CRO-1', delivered: 36 }]);
    const restored = inputOfDraft(payload, ARTICLES, 1);
    expect(restored.state.rows).toEqual(state.rows);
    expect(restored.state.pricing).toBe('replacement');
    expect(restored.dropped).toEqual([]);
  });

  it('nomme l’article d’un brouillon qui n’est plus sur le bon', () => {
    const restored = inputOfDraft({ corrections: [{ sku: 'OLD-1', delivered: 1 }] }, ARTICLES, 1);
    expect(restored.dropped).toEqual(['OLD-1']);
  });
});

/** Les 6 pains aux noix remplacés par 6 pains aux céréales. */
function replacedNoix(): ReviewRowInput {
  const opened = openReplacement(initialRows(ARTICLES)[1]!);
  return {
    ...opened,
    replacement: { ...opened.replacement!, replacementSku: 'CER-1', replacementQuantity: 6 },
  };
}

describe('delivered-review-input — repris ou laissé', () => {
  it('laissé au client, la ligne retrouve son livré ; repris, elle le perd de nouveau', () => {
    const kept = setOriginalKept(replacedNoix(), true);
    expect(kept.delivered).toBe(6);
    expect(kept.replacement?.originalKept).toBe(true);
    expect(setOriginalKept(kept, false).delivered).toBe(0);
  });

  it('🔴 tous laissés : le prix est forcé au prix du remplaçant, sans choix', () => {
    const rows = [initialRows(ARTICLES)[0]!, setOriginalKept(replacedNoix(), true)];
    expect(hasTakenBack(rows)).toBe(false);
    expect(reviewInputOf(base({ rows }), ARTICLES, false)).toEqual({
      corrections: [],
      replacements: [
        {
          replacedSku: 'NOI-1',
          replacedQuantity: 6,
          replacementSku: 'CER-1',
          replacementQuantity: 6,
          replacementSaleUnit: 'piece',
          originalKept: true,
          reason: null,
        },
      ],
      extras: [],
      replacementPricing: 'replacement',
    });
  });

  it('un remplacement repris à côté d’un laissé : le prix choisi est exigé', () => {
    const croissants = setReplacedQuantity(openReplacement(initialRows(ARTICLES)[0]!), 4);
    const rows = [
      {
        ...croissants,
        replacement: {
          ...croissants.replacement!,
          replacementSku: 'BRI-1',
          replacementQuantity: 4,
        },
      },
      setOriginalKept(replacedNoix(), true),
    ];
    expect(hasTakenBack(rows)).toBe(true);
    expect(reviewInputOf(base({ rows }), ARTICLES, false)).toBeNull();
    expect(
      reviewInputOf(base({ rows, pricing: 'as_ordered' }), ARTICLES, false)?.replacementPricing,
    ).toBe('as_ordered');
  });

  it('le brouillon garde « laissé » ; un brouillon d’avant ce choix se lit « repris »', () => {
    const state = base({
      rows: [initialRows(ARTICLES)[0]!, setOriginalKept(replacedNoix(), true)],
    });
    const payload = draftPayloadOf(state, ARTICLES);
    expect(payload.replacements?.[0]?.originalKept).toBe(true);
    expect(inputOfDraft(payload, ARTICLES, 1).state.rows).toEqual(state.rows);

    const old = inputOfDraft(
      { replacements: [{ replacedSku: 'NOI-1', replacedQuantity: 6, replacementSku: 'CER-1' }] },
      ARTICLES,
      1,
    );
    expect(old.state.rows[1]?.replacement?.originalKept).toBe(false);
    expect(old.state.rows[1]?.delivered).toBe(0);
  });
});
