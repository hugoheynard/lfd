import { describe, expect, it } from 'vitest';

import {
  chosenAppNameOf,
  OTHER_APP_CHOICE,
  type ParticularSettlementChoice,
  settlementBlockersOf,
  settlementMentionOf,
  settlementPayloadOf,
} from './particular-settlement-draft';

const BASE: ParticularSettlementChoice = {
  mode: 'third_party_app',
  appChoice: null,
  listedAppName: null,
  otherName: '',
  reference: '',
};

describe('particular-settlement-draft — le règlement hors de chez nous', () => {
  it('les deux modes de la boutique partent tels quels', () => {
    expect(settlementPayloadOf({ ...BASE, mode: 'shop_till' })).toEqual({ venue: 'shop_till' });
    expect(settlementPayloadOf({ ...BASE, mode: 'shop_till_prepaid' })).toEqual({
      venue: 'shop_till_prepaid',
    });
    expect(settlementBlockersOf({ ...BASE, mode: 'shop_till' })).toEqual([]);
  });

  it('application tierce sans choix : rien ne part, et le panier le dit', () => {
    expect(settlementPayloadOf(BASE)).toBeNull();
    expect(settlementBlockersOf(BASE)).toEqual(['Application tierce à choisir.']);
  });

  it('une application de la liste part par son identifiant, la référence rognée', () => {
    expect(settlementPayloadOf({ ...BASE, appChoice: 'app1', reference: '  UB-42 ' })).toEqual({
      venue: 'third_party_app',
      appId: 'app1',
      orderReference: 'UB-42',
    });
  });

  it('une référence blanche part absente : elle se complète plus tard', () => {
    expect(settlementPayloadOf({ ...BASE, appChoice: 'app1', reference: '   ' })).toEqual({
      venue: 'third_party_app',
      appId: 'app1',
    });
  });

  it('« Autre » exige un nom, et part par son nom', () => {
    const other = { ...BASE, appChoice: OTHER_APP_CHOICE };
    expect(settlementPayloadOf(other)).toBeNull();
    expect(settlementBlockersOf(other)).toEqual(['Nom de l’application tierce à écrire.']);
    expect(settlementPayloadOf({ ...other, otherName: ' Deliveroo ' })).toEqual({
      venue: 'third_party_app',
      appName: 'Deliveroo',
    });
  });

  it('nomme l’application dans la mention', () => {
    const listed = { ...BASE, appChoice: 'app1', listedAppName: 'Uber Eats' };
    expect(chosenAppNameOf(listed)).toBe('Uber Eats');
    expect(settlementMentionOf('third_party_app', 'Uber Eats')).toContain('Uber Eats');
    expect(settlementMentionOf('shop_till', null)).toContain('au retrait');
    expect(settlementMentionOf('shop_till_prepaid', null)).toContain('Déjà réglée');
  });
});
