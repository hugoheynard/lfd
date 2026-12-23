import { describe, expect, it } from 'vitest';

import {
  draftOf,
  retailInvoiceIssues,
  retailInvoicePayload,
  type RetailInvoiceDraft,
} from './retail-invoice-draft';

const DRAFT: RetailInvoiceDraft = {
  name: ' Jeanne Martin ',
  address: '12 rue du Lac\n\n 73000 Chambéry ',
  countryCode: 'FR',
  email: '',
};

describe('la saisie d’une facture de particulier', () => {
  it('reprend ce qu’on sait, et propose la France quand le pays manque', () => {
    expect(
      draftOf({
        name: 'Jeanne',
        addressLines: ['1 rue A', '75011 Paris'],
        countryCode: null,
        email: null,
      }),
    ).toEqual({ name: 'Jeanne', address: '1 rue A\n75011 Paris', countryCode: 'FR', email: '' });
  });

  it('rogne, saute les lignes vides, et n’envoie pas d’e-mail vide', () => {
    expect(retailInvoicePayload(DRAFT)).toEqual({
      name: 'Jeanne Martin',
      addressLines: ['12 rue du Lac', '73000 Chambéry'],
      countryCode: 'FR',
    });
    expect(retailInvoicePayload({ ...DRAFT, email: ' j@m.test ' })?.email).toBe('j@m.test');
  });

  it('nomme chaque champ à corriger, et n’envoie rien', () => {
    const bad = { name: ' ', address: '\n', countryCode: null, email: 'jeanne@' };
    expect(Object.keys(retailInvoiceIssues(bad)).sort()).toEqual([
      'address',
      'countryCode',
      'email',
      'name',
    ]);
    expect(retailInvoicePayload(bad)).toBeNull();
    expect(retailInvoiceIssues({ ...DRAFT, address: 'a\nb\nc\nd\ne\nf\ng' }).address).toContain(
      '6 lignes',
    );
  });
});
