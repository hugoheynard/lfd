import { describe, expect, it } from 'vitest';

import {
  closeReplacement,
  globalPricingOf,
  initialRows,
  isAltered,
  openReplacement,
  reviewBlocker,
  reviewInputOf,
  setDelivered,
  setReplacementQuantity,
  type ReviewInputState,
  type ReviewRowInput,
} from './delivered-review-input';
import type { HandedOverArticle } from './handed-over-note';

/**
 * Les règles de saisie de « Revoir le bon remis » (SPEC § 4) : les bornes
 * du parti et des remplacements, les valeurs d'un remplacement neuf, ce qui
 * s'envoie, et ce qui retient « Valider ».
 */

const CROISSANT: HandedOverArticle = {
  sku: 'CRO-1',
  productName: 'Croissant',
  saleUnit: 'piece',
  ordered: 35,
  handedOver: 35,
};
const PAC: HandedOverArticle = {
  sku: 'PAC-1',
  productName: 'Pain au chocolat',
  saleUnit: 'piece',
  ordered: 25,
  handedOver: 25,
};
const ARTICLES = [CROISSANT, PAC];
const BAGUETTE = { sku: 'BAG-1', saleUnit: 'piece' as const };

function state(rows: readonly ReviewRowInput[], change: Partial<ReviewInputState> = {}) {
  return {
    rows,
    extras: [],
    movedGestureOrders: [],
    reasonCode: null,
    reason: '',
    ...change,
  } satisfies ReviewInputState;
}

describe('le parti', () => {
  it('se borne de 0 au commandé', () => {
    const [row] = initialRows([CROISSANT]);
    expect(setDelivered(row!, CROISSANT, 40).delivered).toBe(35);
    expect(setDelivered(row!, CROISSANT, -2).delivered).toBe(0);
  });

  it('une ligne au parti du bon est inchangée ; un autre parti la modifie', () => {
    const [row] = initialRows([CROISSANT]);
    expect(isAltered(row!, CROISSANT)).toBe(false);
    expect(isAltered(setDelivered(row!, CROISSANT, 31), CROISSANT)).toBe(true);
  });
});

describe('le remplacement', () => {
  it('s’ouvre avec le premier article, un remplaçant, au prix des originaux, sans toucher au parti', () => {
    const [row] = initialRows([PAC]);
    const opened = openReplacement(row!, BAGUETTE);
    expect(opened.delivered).toBe(25);
    expect(opened.replacement).toEqual({
      replacedQuantity: null,
      originalKept: false,
      replacementSku: 'BAG-1',
      replacementUnit: 'piece',
      replacementQuantity: 1,
      pricing: 'as_ordered',
    });
  });

  it('les remplaçants vont de 1 sans maximum', () => {
    const row = openReplacement(initialRows([PAC])[0]!, BAGUETTE);
    expect(setReplacementQuantity(row, 0).replacement?.replacementQuantity).toBe(1);
    expect(setReplacementQuantity(row, 400).replacement?.replacementQuantity).toBe(400);
  });

  /**
   * Régression : sur ORD-656, « Parti » à 9 puis « manquants : 9 » déduisait
   * deux fois (0 parti, 9 remplacés). « Parti » est désormais le seul chiffre
   * de l'original : envoyé tel quel, jamais diminué des manquants.
   */
  it('double déduction : le parti part tel que saisi, et le remplacement sans quantité remplacée (null)', () => {
    const twelve: HandedOverArticle = { ...CROISSANT, ordered: 12, handedOver: 12 };
    const row = setDelivered(openReplacement(initialRows([twelve])[0]!, BAGUETTE), twelve, 3);
    const input = reviewInputOf(state([row]), [twelve], false);
    expect(input?.corrections).toEqual([{ sku: 'CRO-1', delivered: 3, reason: null }]);
    expect(input?.replacements[0]?.replacedQuantity).toBeNull();
    expect(row.delivered).toBe(3);
  });

  it('« Ce n’était pas un remplacement » le supprime sans toucher au parti', () => {
    const row = setDelivered(openReplacement(initialRows([PAC])[0]!, BAGUETTE), PAC, 20);
    expect(closeReplacement(row)).toMatchObject({ delivered: 20, replacement: null });
  });

  it('envoie le prix de chaque remplacement ; gardé, celui du remplaçant', () => {
    const rows = [
      openReplacement(initialRows([CROISSANT])[0]!, BAGUETTE),
      {
        ...openReplacement(initialRows([PAC])[0]!, BAGUETTE),
        replacement: {
          ...openReplacement(initialRows([PAC])[0]!, BAGUETTE).replacement!,
          originalKept: true,
        },
      },
    ];
    const input = reviewInputOf(state(rows), ARTICLES, false);
    expect(input?.replacements.map((line) => line.pricing)).toEqual(['as_ordered', 'replacement']);
    expect(input?.replacementPricing).toBe('as_ordered');
    expect(globalPricingOf([rows[1]!])).toBe('replacement');
  });
});

describe('ce qui retient « Valider »', () => {
  it('rien n’a changé : aucun envoi', () => {
    const rows = initialRows(ARTICLES);
    expect(reviewInputOf(state(rows), ARTICLES, false)).toBeNull();
    expect(reviewBlocker(state(rows), ARTICLES, false)).toEqual({ kind: 'nothing' });
  });

  it('un changement sans motif : le motif manque', () => {
    const rows = [
      setDelivered(initialRows([CROISSANT])[0]!, CROISSANT, 31),
      initialRows([PAC])[0]!,
    ];
    expect(reviewBlocker(state(rows), ARTICLES, false)).toEqual({ kind: 'reason' });
    expect(
      reviewBlocker(state(rows, { reasonCode: 'incomplete_batch' }), ARTICLES, false),
    ).toBeNull();
  });

  it('« Autre » demande une précision, au motif commun comme à un motif propre', () => {
    const changed = setDelivered(initialRows([CROISSANT])[0]!, CROISSANT, 31);
    const rows = [changed, initialRows([PAC])[0]!];
    expect(reviewBlocker(state(rows, { reasonCode: 'other' }), ARTICLES, false)).toEqual({
      kind: 'reason_text',
    });
    const own = [{ ...changed, reason: { code: 'other' as const, text: '' } }, rows[1]!];
    expect(reviewBlocker(state(own, { reasonCode: 'incomplete_batch' }), ARTICLES, false)).toEqual({
      kind: 'reason_text',
    });
  });

  it('un remplaçant non choisi rend la saisie incomplète', () => {
    const rows = [openReplacement(initialRows([CROISSANT])[0]!, null), initialRows([PAC])[0]!];
    expect(reviewBlocker(state(rows, { reasonCode: 'other' }), ARTICLES, false)).toEqual({
      kind: 'incomplete',
    });
  });

  it('le motif propre d’une ligne vaut pour son livré et son remplacement', () => {
    const row = {
      ...setDelivered(openReplacement(initialRows([PAC])[0]!, BAGUETTE), PAC, 20),
      reason: { code: 'damaged_in_transit' as const, text: '' },
    };
    const input = reviewInputOf(state([initialRows([CROISSANT])[0]!, row]), ARTICLES, false);
    expect(input?.corrections[0]?.reason).toEqual({ code: 'damaged_in_transit', text: '' });
    expect(input?.replacements[0]?.reason).toEqual({ code: 'damaged_in_transit', text: '' });
  });
});
