import { describe, expect, it } from 'vitest';

import {
  emptySupplementLine,
  isEmptySupplementDraft,
  repeatedSkus,
  supplementDraftPayloadOf,
  supplementInputOfDraft,
  supplementLinesOf,
} from './supplement-lines';

/**
 * La saisie de « Des articles en plus » : les articles que l'aperçu lit
 * (toutes les lignes complètes, aucun article dit deux fois), et le brouillon —
 * vide tant qu'aucune ligne ne porte un article ou une quantité, et qu'il n'y
 * a ni motif ni précision ; l'unité par défaut ne compte pas.
 */
const line = (key: number, sku: string, quantity: number | null) => ({
  ...emptySupplementLine(key),
  sku,
  quantity,
});

describe('supplementLinesOf', () => {
  it('rend les articles complets, référence nettoyée', () => {
    expect(supplementLinesOf([line(0, ' VIE-001-1 ', 2), line(1, 'PAI-002-1', 3)])).toEqual([
      { sku: 'VIE-001-1', quantity: 2, saleUnit: 'piece' },
      { sku: 'PAI-002-1', quantity: 3, saleUnit: 'piece' },
    ]);
  });

  it('une ligne incomplète ou un article dit deux fois ne se lit pas', () => {
    expect(supplementLinesOf([line(0, 'VIE-001-1', 2), line(1, '', 3)])).toBeNull();
    expect(supplementLinesOf([line(0, 'VIE-001-1', 0)])).toBeNull();
    expect(supplementLinesOf([line(0, 'VIE-001-1', 2), line(1, 'VIE-001-1 ', 1)])).toBeNull();
    expect(repeatedSkus([line(0, 'VIE-001-1', 2), line(1, ' VIE-001-1', 1)])).toEqual(
      new Set(['VIE-001-1']),
    );
  });
});

describe('isEmptySupplementDraft', () => {
  const blank = { lines: [emptySupplementLine(0)], reasonCode: null, reason: '  ' };

  it('la saisie d’une fenêtre ouverte est vide, l’unité changée seule aussi', () => {
    expect(isEmptySupplementDraft(supplementDraftPayloadOf(blank))).toBe(true);
    expect(
      isEmptySupplementDraft(
        supplementDraftPayloadOf({
          ...blank,
          lines: [{ ...emptySupplementLine(0), saleUnit: 'weight' }],
        }),
      ),
    ).toBe(true);
    expect(isEmptySupplementDraft({})).toBe(true);
  });

  it('un article, une quantité, le motif ou sa précision suffisent', () => {
    expect(
      isEmptySupplementDraft(supplementDraftPayloadOf({ ...blank, lines: [line(0, 'X', null)] })),
    ).toBe(false);
    expect(
      isEmptySupplementDraft(supplementDraftPayloadOf({ ...blank, lines: [line(0, '', 2)] })),
    ).toBe(false);
    expect(
      isEmptySupplementDraft(
        supplementDraftPayloadOf({ ...blank, reasonCode: 'surplus_not_declared' }),
      ),
    ).toBe(false);
    expect(isEmptySupplementDraft(supplementDraftPayloadOf({ ...blank, reason: 'vu' }))).toBe(
      false,
    );
  });
});

describe('supplementInputOfDraft', () => {
  it('relit les lignes du brouillon, et rouvre une ligne vide sans ligne', () => {
    const state = supplementInputOfDraft(
      { lines: [{ sku: 'GRAV-1', quantity: 150, saleUnit: 'weight' }, {}], reason: 'vu' },
      5,
    );
    expect(state).toEqual({
      lines: [
        { key: 5, sku: 'GRAV-1', saleUnit: 'weight', quantity: 150 },
        { key: 6, sku: '', saleUnit: 'piece', quantity: null },
      ],
      reasonCode: null,
      reason: 'vu',
    });
    expect(supplementInputOfDraft({}, 1).lines).toEqual([emptySupplementLine(1)]);
  });
});
