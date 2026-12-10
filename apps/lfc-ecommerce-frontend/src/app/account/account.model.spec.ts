import type { CompanyView } from '@lfd/contracts';

import { TOMMEUSES } from '../client/mon-compte/account.fixture';
import {
  directDebitSuspended,
  payerIsPublic,
  settlementSummary,
  settlesOnAccount,
} from './account.model';
import { accountAwaitingOpening } from './settles-on-account';

const GRANTED: CompanyView = TOMMEUSES;
const SUSPENDED: CompanyView = { ...TOMMEUSES, directDebitBlocked: true };
const NONE: CompanyView = { ...TOMMEUSES, grantedTerms: [] };

describe('le règlement au compte', () => {
  it('ne s’exerce que sur un mensuel accordé ET non suspendu', () => {
    expect(settlesOnAccount(GRANTED)).toBe(true);
    expect(settlesOnAccount(SUSPENDED)).toBe(false);
    expect(settlesOnAccount(NONE)).toBe(false);
    expect(settlesOnAccount(null)).toBe(false);
  });

  it('ne se dit suspendu que si le crédit est accordé', () => {
    expect(directDebitSuspended(SUSPENDED)).toBe(true);
    expect(directDebitSuspended(GRANTED)).toBe(false);
    expect(directDebitSuspended({ ...NONE, directDebitBlocked: true })).toBe(false);
  });

  it('ne dit jamais « prélèvement suspendu » à un organisme public : il n’est pas prélevé', () => {
    expect(directDebitSuspended({ ...SUSPENDED, payerIsPublic: true })).toBe(false);
    expect(payerIsPublic({ ...GRANTED, payerIsPublic: true })).toBe(true);
    expect(payerIsPublic(GRANTED)).toBe(false);
    expect(payerIsPublic(null)).toBe(false);
  });

  it('ne résume pas un crédit suspendu parmi les moyens de règlement', () => {
    expect(settlementSummary(GRANTED)).toContain(' · ');
    expect(settlementSummary(SUSPENDED)).toBe('À la commande');
  });
});

/** Le serveur sert le verdict de la passation (`accountSettlement`) : il prime sur le calcul local. */
describe('le verdict du serveur sur le règlement au compte', () => {
  it('suit `accountSettlement` quand il est servi, même mensuel accordé', () => {
    expect(settlesOnAccount({ ...GRANTED, accountSettlement: 'granted' })).toBe(true);
    expect(settlesOnAccount({ ...GRANTED, status: 'pending', accountSettlement: 'none' })).toBe(
      false,
    );
    expect(settlesOnAccount({ ...GRANTED, accountSettlement: 'blocked' })).toBe(false);
  });

  it('dit le prélèvement suspendu sur « blocked », et sur lui seul', () => {
    expect(directDebitSuspended({ ...GRANTED, accountSettlement: 'blocked' })).toBe(true);
    expect(directDebitSuspended({ ...SUSPENDED, accountSettlement: 'none' })).toBe(false);
  });

  it('nomme le statut qui retient un mensuel accordé', () => {
    expect(
      accountAwaitingOpening({ ...GRANTED, status: 'pending', accountSettlement: 'none' }),
    ).toBe('pending');
    expect(
      accountAwaitingOpening({ ...GRANTED, status: 'suspended', accountSettlement: 'none' }),
    ).toBe('suspended');
    expect(
      accountAwaitingOpening({ ...NONE, status: 'pending', accountSettlement: 'none' }),
    ).toBeNull();
    expect(accountAwaitingOpening({ ...GRANTED, status: 'pending' })).toBeNull();
    expect(accountAwaitingOpening(null)).toBeNull();
  });
});
