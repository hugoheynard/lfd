import { describe, expect, it } from 'vitest';

import { draftOf, inputOf, isEmptyDraft, sameDraft } from './localized-draft';

describe('les textes traduisibles de la Folie Shop', () => {
  it('lit un texte absent comme une saisie vide, et les traductions manquantes comme vides', () => {
    expect(draftOf(null)).toEqual({ fr: '', en: '', it: '' });
    expect(draftOf({ fr: 'Noir', en: 'Black' })).toEqual({ fr: 'Noir', en: 'Black', it: '' });
  });

  it('rogne chaque langue et omet les traductions vides', () => {
    expect(inputOf({ fr: ' Noir ', en: '  ', it: 'Nero ' })).toEqual({ fr: 'Noir', it: 'Nero' });
  });

  it('envoie un français vide tel quel : c’est le domaine qui le refuse', () => {
    expect(inputOf({ fr: '  ', en: 'Black', it: '' })).toEqual({ fr: '', en: 'Black' });
  });

  it('compare deux saisies une fois rognées', () => {
    expect(sameDraft({ fr: 'Noir ', en: '', it: '' }, { fr: 'Noir', en: ' ', it: '' })).toBe(true);
    expect(sameDraft({ fr: 'Noir', en: '', it: '' }, { fr: 'Noir', en: 'Black', it: '' })).toBe(
      false,
    );
    expect(isEmptyDraft({ fr: ' ', en: '', it: '' })).toBe(true);
  });
});
