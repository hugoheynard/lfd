import { describe, expect, it } from 'vitest';

import {
  correctionDraftPayloadOf,
  correctionInputOfDraft,
  departingOf,
  handedOverQuantities,
  isEmptyCorrectionDraft,
} from './delivered-correction-draft';
import type { HandedOverArticle } from './handed-over-note';

/**
 * La saisie de « Corriger le livré » : le brouillon ne range que les écarts
 * au bon remis (un champ vidé est `null`, un article comme le bon est
 * absent), une saisie sans écart ni motif est vide, le brouillon se rejoue sur
 * le bon d'aujourd'hui en nommant l'écart d'un article disparu, et la
 * simulation ne lit qu'une saisie complète, dans les bornes, qui s'écarte du bon.
 */
const ARTICLES: readonly HandedOverArticle[] = [
  { sku: 'VIE-001-1', productName: 'Croissant', saleUnit: 'piece', ordered: 5, handedOver: 4 },
  { sku: 'SAU-001-1', productName: 'Saumon', saleUnit: 'weight', ordered: 500, handedOver: 500 },
];

const quantities = (vie: number | null, sau: number | null) =>
  new Map([
    ['VIE-001-1', vie],
    ['SAU-001-1', sau],
  ]);

describe('correctionDraftPayloadOf', () => {
  it('ne range que les écarts, et un champ vidé en `null`', () => {
    expect(
      correctionDraftPayloadOf(ARTICLES, {
        quantities: quantities(5, null),
        reasonCode: 'shortfall_not_declared',
        reason: '  ',
      }),
    ).toEqual({
      changes: [
        { sku: 'VIE-001-1', quantity: 5 },
        { sku: 'SAU-001-1', quantity: null },
      ],
      reasonCode: 'shortfall_not_declared',
    });
  });

  it('une saisie comme le bon, sans motif ni précision, est vide', () => {
    const payload = correctionDraftPayloadOf(ARTICLES, {
      quantities: handedOverQuantities(ARTICLES),
      reasonCode: null,
      reason: '',
    });
    expect(payload).toEqual({ changes: [] });
    expect(isEmptyCorrectionDraft(payload)).toBe(true);
    expect(isEmptyCorrectionDraft({ changes: [], reason: 'vu' })).toBe(false);
    expect(isEmptyCorrectionDraft({ changes: [{ sku: 'VIE-001-1', quantity: null }] })).toBe(false);
  });
});

describe('correctionInputOfDraft', () => {
  it('rejoue les écarts sur le bon, et nomme celui d’un article qui n’y est plus', () => {
    const state = correctionInputOfDraft(ARTICLES, {
      changes: [
        { sku: 'PAI-002-1', quantity: 3 },
        { sku: 'VIE-001-1', quantity: 9 },
      ],
      reason: 'au comptoir',
    });
    expect(state.quantities).toEqual(quantities(9, 500));
    expect(state.dropped).toEqual(['PAI-002-1']);
    expect(state.reasonCode).toBeNull();
    expect(state.reason).toBe('au comptoir');
  });

  it('sans brouillon, chaque article à sa quantité remise', () => {
    expect(correctionInputOfDraft(ARTICLES, {})).toEqual({
      quantities: quantities(4, 500),
      dropped: [],
      reasonCode: null,
      reason: '',
    });
  });
});

describe('departingOf', () => {
  it('rend le livré de chaque article, dans l’ordre du bon', () => {
    expect(departingOf(ARTICLES, quantities(3, 500))).toEqual([
      { sku: 'VIE-001-1', quantity: 3 },
      { sku: 'SAU-001-1', quantity: 500 },
    ]);
  });

  it('rien sans écart, avec un champ vide, ou au-delà du commandé', () => {
    expect(departingOf(ARTICLES, quantities(4, 500))).toBeNull();
    expect(departingOf(ARTICLES, quantities(3, null))).toBeNull();
    expect(departingOf(ARTICLES, quantities(6, 500))).toBeNull();
    expect(departingOf([], new Map())).toBeNull();
  });
});
