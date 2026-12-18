import { describe, expect, it } from 'vitest';

import { pastedList } from './offer-list';

describe('pastedList', () => {
  it('lit « nom;e-mail » par ligne, et ignore les lignes vides', () => {
    expect(pastedList(' Ada Lovelace ; ada@test.fr \n\n Alan;alan@test.fr\r\n')).toEqual({
      recipients: [
        { name: 'Ada Lovelace', email: 'ada@test.fr' },
        { name: 'Alan', email: 'alan@test.fr' },
      ],
      unreadable: [],
    });
  });

  it('coupe à la dernière « ; » : un nom peut en contenir une', () => {
    expect(pastedList('Duo; les Deux;duo@test.fr').recipients).toEqual([
      { name: 'Duo; les Deux', email: 'duo@test.fr' },
    ]);
  });

  it('nomme les lignes sans séparateur, sans nom ou sans adresse', () => {
    expect(pastedList('ada@test.fr\n;x@test.fr\nAlan;\nBob;bob@test.fr').unreadable).toEqual([
      1, 2, 3,
    ]);
  });
});
