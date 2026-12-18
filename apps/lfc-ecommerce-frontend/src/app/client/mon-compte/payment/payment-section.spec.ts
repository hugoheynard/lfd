import type { CompanyView } from '@lfd/contracts';

import { EN } from '../../copy/en';
import { FR } from '../../copy/fr';
import { IT } from '../../copy/it';
import { asRole, TOMMEUSES } from '../account.fixture';
import { canRequestMonthly, monthlyTermState, monthlyTermView } from './payment-section';

const GRANTED: CompanyView = TOMMEUSES;
const REQUESTED: CompanyView = { ...TOMMEUSES, grantedTerms: [], requestedTerm: 'monthly' };
const NONE: CompanyView = { ...TOMMEUSES, grantedTerms: [], requestedTerm: null };
const SUSPENDED: CompanyView = { ...TOMMEUSES, directDebitBlocked: true };
/** Un site facturé par sa maison mère, qui n'a pas le crédit. */
const SITE: CompanyView = { ...NONE, billedByParent: true };

describe('l’état du crédit mensuel', () => {
  it('se lit sur `grantedTerms` puis `requestedTerm`, et rien d’autre', () => {
    expect(monthlyTermState(GRANTED)).toBe('granted');
    expect(monthlyTermState(REQUESTED)).toBe('requested');
    expect(monthlyTermState(NONE)).toBe('none');
    expect(monthlyTermState(null)).toBe('none');
  });

  it('dit « suspendu » quand le prélèvement du crédit accordé est bloqué — et ne laisse pas redemander', () => {
    expect(monthlyTermState(SUSPENDED)).toBe('suspended');
    expect(canRequestMonthly(SUSPENDED)).toBe(false);
    expect(monthlyTermView('suspended', FR.account)).toEqual({
      badge: FR.account.stateSuspended,
      variant: 'warning',
      note: FR.account.termSuspendedSub,
    });
  });

  /** Le serveur solde la demande à l'accord ; si les deux coexistaient, l'accord l'emporte. */
  it('dit « accordé » quand le terme est accordé, même avec une demande restée posée', () => {
    expect(monthlyTermState({ ...GRANTED, requestedTerm: 'monthly' })).toBe('granted');
  });

  it('ne se demande qu’en owner/admin, et seulement sans accord ni demande en cours', () => {
    expect(canRequestMonthly(NONE)).toBe(true);
    expect(canRequestMonthly(asRole('admin', NONE))).toBe(true);
    expect(canRequestMonthly(asRole('orders', NONE))).toBe(false);
    expect(canRequestMonthly(asRole('billing', NONE))).toBe(false);
    expect(canRequestMonthly(GRANTED)).toBe(false);
    expect(canRequestMonthly(REQUESTED)).toBe(false);
    expect(canRequestMonthly(null)).toBe(false);
  });

  it('accordé au virement, la phrase dit le virement ; un moyen non lu garde la phrase commune', () => {
    expect(monthlyTermView('granted', FR.account, 'bank_transfer').note).toBe(
      FR.account.termGrantedTransferSub,
    );
    expect(monthlyTermView('granted', FR.account, 'sepa_debit').note).toBe(
      FR.account.termGrantedSub,
    );
    expect(monthlyTermView('granted', FR.account, null).note).toBe(FR.account.termGrantedSub);
    expect(monthlyTermView('granted', FR.account, 'card_link').note).toBe(
      FR.account.termGrantedCardLinkSub,
    );
  });

  /**
   * Régression : un site facturé par sa maison mère se voyait proposer
   * « Demander le règlement mensuel » à son nom — une demande que personne ne
   * lisait, et que le serveur refuse désormais.
   */
  it('dit qu’un site suit sa maison mère, et ne lui laisse pas demander', () => {
    expect(monthlyTermState(SITE)).toBe('parent');
    expect(canRequestMonthly(SITE)).toBe(false);
    expect(monthlyTermState({ ...GRANTED, billedByParent: true })).toBe('granted');
    expect(monthlyTermView('parent', FR.account)).toEqual({
      badge: FR.account.stateUnavailable,
      variant: 'neutral',
      note: FR.account.termParentSub,
    });
  });

  it('nomme chaque état par sa pastille, son ton et sa phrase', () => {
    expect(monthlyTermView('granted', FR.account)).toEqual({
      badge: FR.account.stateActive,
      variant: 'success',
      note: FR.account.termGrantedSub,
    });
    expect(monthlyTermView('requested', FR.account)).toEqual({
      badge: FR.account.stateRequested,
      variant: 'warning',
      note: FR.account.termRequestedSub,
    });
    expect(monthlyTermView('none', FR.account)).toEqual({
      badge: FR.account.stateUnavailable,
      variant: 'neutral',
      note: FR.account.termNoneSub,
    });
  });

  /**
   * Régression : « Accordé le 14/02/2024 · plafond 2 000 € » était écrit en dur
   * et lu par tout le monde. `CompanyView` ne porte ni date d'accord ni
   * plafond : aucune phrase du crédit ne peut plus en affirmer.
   */
  it('n’affirme ni date ni plafond, dans aucune langue et dans aucun état', () => {
    for (const copy of [FR.account, EN.account, IT.account]) {
      expect('termMonthlySub' in copy).toBe(false);
      for (const state of ['granted', 'parent', 'requested', 'none'] as const) {
        const { badge, note } = monthlyTermView(state, copy);
        expect(`${badge} ${note}`).not.toMatch(/\d/);
        expect(`${badge} ${note}`).not.toMatch(/€/);
      }
    }
  });
});
