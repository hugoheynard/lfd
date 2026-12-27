import type { EventOrderTermsView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import type { EventCustomer } from './event-customers.service';
import {
  EMPTY_TERMS_DRAFT,
  draftFromTerms,
  fitDraft,
  matchesTerms,
  missingTerms,
  payloadOf,
  settlementRefusal,
  withSettlement,
} from './event-order-terms';

const CUSTOMER: EventCustomer = {
  id: 'cmp_1',
  displayName: 'SAS Périn',
  preferredPickupId: null,
  status: 'active',
  settlesOnAccount: true,
  payerIsPublic: false,
  payerIsInHouse: false,
  addresses: [],
  buyers: [
    { userId: 'usr_1', firstName: 'Ana', lastName: 'Roy', email: 'a@x.fr', role: 'orders' },
    { userId: 'usr_2', firstName: 'Léo', lastName: 'Périn', email: 'l@x.fr', role: 'owner' },
  ],
};

const TERMS: EventOrderTermsView = {
  companyId: 'cmp_1',
  companyName: 'SAS Périn',
  buyerUserId: 'usr_1',
  buyerName: 'Ana Roy',
  settlement: 'link',
  deposit: { kind: 'amount', amountCents: 15_010 },
};

describe('les termes d’un événement', () => {
  it('prend le détenteur par défaut, et aucun règlement', () => {
    const draft = fitDraft(EMPTY_TERMS_DRAFT, CUSTOMER);
    expect(draft.buyerUserId).toBe('usr_2');
    expect(draft.settlement).toBeNull();
    expect(missingTerms(draft, CUSTOMER)).toEqual(['le règlement']);
  });

  it('remis en saisie, le bloc enregistré se relit à l’identique', () => {
    const draft = fitDraft(draftFromTerms(TERMS), CUSTOMER);
    const payload = payloadOf(draft, CUSTOMER);
    expect(payload !== null && matchesTerms(payload, TERMS)).toBe(true);
  });

  it('retire le règlement que le client suivant ne permet pas', () => {
    const draft = {
      ...EMPTY_TERMS_DRAFT,
      settlement: 'link' as const,
    };
    const fitted = fitDraft(draft, { ...CUSTOMER, payerIsPublic: true });
    expect(fitted.settlement).toBeNull();
  });

  it('efface l’acompte quand le règlement n’en prend pas', () => {
    const draft = fitDraft(draftFromTerms(TERMS), CUSTOMER);
    expect(payloadOf(draft, CUSTOMER)?.deposit).toEqual(TERMS.deposit);
    expect(payloadOf(withSettlement(draft, 'transfer'), CUSTOMER)?.deposit).toEqual(TERMS.deposit);
    expect(payloadOf(withSettlement(draft, 'account'), CUSTOMER)?.deposit).toBeNull();
  });

  it('dit pourquoi un règlement est indisponible', () => {
    expect(settlementRefusal('account', CUSTOMER)).toBeNull();
    expect(settlementRefusal('account', { ...CUSTOMER, settlesOnAccount: false })).toContain(
      'ne règle pas au compte',
    );
    expect(
      settlementRefusal('transfer', { ...CUSTOMER, settlesOnAccount: false, payerIsPublic: true }),
    ).toBeNull();
    expect(settlementRefusal('link', { ...CUSTOMER, payerIsPublic: true })).toContain(
      'organisme public',
    );
  });

  it('impose la commande interne à une maison', () => {
    const house = { ...CUSTOMER, payerIsInHouse: true };
    const draft = fitDraft(draftFromTerms(TERMS), house);
    expect(payloadOf(draft, house)?.settlement).toBe('in_house');
    expect(payloadOf(draft, house)?.deposit).toBeNull();
  });
});
