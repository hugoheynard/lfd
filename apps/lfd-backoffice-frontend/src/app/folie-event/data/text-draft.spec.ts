import { describe, expect, it } from 'vitest';

import { EMPTY_TEXT, optionalTextOf, textDraftOf, textInputOf } from './text-draft';

describe('text-draft', () => {
  it('un texte absent se saisit vide, l’anglais absent aussi', () => {
    expect(textDraftOf(null)).toEqual(EMPTY_TEXT);
    expect(textDraftOf({ fr: 'Bonjour' })).toEqual({ fr: 'Bonjour', en: '' });
    expect(textDraftOf({ fr: 'Bonjour', en: 'Hello' })).toEqual({ fr: 'Bonjour', en: 'Hello' });
  });

  it('textInputOf rogne, et n’envoie l’anglais que s’il est saisi', () => {
    expect(textInputOf({ fr: ' Bonjour ', en: '  ' })).toEqual({ fr: 'Bonjour' });
    expect(textInputOf({ fr: 'Bonjour', en: ' Hello ' })).toEqual({ fr: 'Bonjour', en: 'Hello' });
  });

  it('textInputOf envoie le français même vide : l’API le refuse dans ses mots', () => {
    expect(textInputOf({ fr: '  ', en: 'Hello' })).toEqual({ fr: '', en: 'Hello' });
  });

  it('optionalTextOf efface un texte vidé dans les deux langues', () => {
    expect(optionalTextOf({ fr: ' ', en: ' ' })).toBeNull();
    expect(optionalTextOf({ fr: '', en: 'Hello' })).toEqual({ fr: '', en: 'Hello' });
    expect(optionalTextOf({ fr: 'Salut', en: '' })).toEqual({ fr: 'Salut' });
  });
});
