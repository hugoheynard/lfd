import { describe, expect, it } from 'vitest';

import { draftPayloadOf, emptyLine, isEmptySubstitutionDraft } from './substitution-lines';

/**
 * La saisie vide du remplacement ne s'enregistre pas : celle d'une fenêtre
 * qu'on vient d'ouvrir, et toute saisie qui ne porte ni article, ni quantité,
 * ni prix, ni motif — l'unité par défaut ne compte pas.
 */
describe('isEmptySubstitutionDraft', () => {
  const blank = { lines: [emptyLine(0)], pricing: null, reasonCode: null, reason: '' };

  it('la saisie d’une fenêtre ouverte est vide, l’unité changée seule aussi', () => {
    expect(isEmptySubstitutionDraft(draftPayloadOf(blank))).toBe(true);
    expect(
      isEmptySubstitutionDraft(
        draftPayloadOf({ ...blank, lines: [{ ...emptyLine(0), replacementUnit: 'weight' }] }),
      ),
    ).toBe(true);
    expect(isEmptySubstitutionDraft({})).toBe(true);
  });

  it('un article, une quantité, le prix, le motif ou sa précision suffisent', () => {
    expect(
      isEmptySubstitutionDraft(
        draftPayloadOf({ ...blank, lines: [{ ...emptyLine(0), replacedSku: 'BAG-001-1' }] }),
      ),
    ).toBe(false);
    expect(
      isEmptySubstitutionDraft(
        draftPayloadOf({ ...blank, lines: [{ ...emptyLine(0), replacementQuantity: 2 }] }),
      ),
    ).toBe(false);
    expect(isEmptySubstitutionDraft(draftPayloadOf({ ...blank, pricing: 'as_ordered' }))).toBe(
      false,
    );
    expect(
      isEmptySubstitutionDraft(
        draftPayloadOf({ ...blank, reasonCode: 'substitution_not_declared' }),
      ),
    ).toBe(false);
    expect(isEmptySubstitutionDraft(draftPayloadOf({ ...blank, reason: 'vu au comptoir' }))).toBe(
      false,
    );
  });
});
