import type { LedgerAccountsView, PendingLedgerAccountView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { ledgerAccountWarnings } from './ledger-account-warnings';

const row = (
  payerCompanyId: string,
  legalName: string,
  siren: string,
  proposedCode: string | null,
): PendingLedgerAccountView => ({
  payerCompanyId,
  legalName,
  siren,
  proposedCode,
  reference: null,
});

const FROZEN = {
  payerCompanyId: 'frozen',
  reference: null,
  legalName: 'Le Chalet',
  siren: '552100554',
  code: 'CLECHALET',
};

const warnings = (
  pending: LedgerAccountsView['pending'],
  assigned: LedgerAccountsView['assigned'] = [],
): ReadonlyMap<string, readonly string[]> =>
  ledgerAccountWarnings({ pending, assigned }, (pendingRow) => pendingRow.proposedCode ?? '');

describe('ledgerAccountWarnings', () => {
  it('cite le compte déjà figé sur le même SIREN, même sous un autre nom', () => {
    const found = warnings([row('a', 'Refuge du Lac', '552100554', 'CREFUGEDULAC')], [FROZEN]);

    expect(found.get('a')).toEqual([
      "Même SIREN (552100554) que « Le Chalet » (CLECHALET, déjà figé) : c'est la même entreprise. Vérifiez qu'elle doit bien avoir plusieurs comptes.",
    ]);
  });

  it('prévient les deux lignes quand aucun des deux codes n’est figé', () => {
    const found = warnings([
      row('a', 'Le Chalet', '552100554', 'CLECHALET'),
      row('b', 'Le Chalet', '552100554', 'CLECHALET-2'),
    ]);

    expect([...found.keys()]).toEqual(['a', 'b']);
    // Même SIREN ET même nom : un seul avertissement, celui du SIREN.
    expect(found.get('b')).toHaveLength(1);
    expect(found.get('b')?.[0]).toContain('(CLECHALET, à valider aussi)');
  });

  it('distingue deux entreprises au même nom', () => {
    const found = warnings([row('a', 'Le Chalet SAS', '732829320', 'CLECHALET-2')], [FROZEN]);

    expect(found.get('a')?.[0]).toContain('Même nom que « Le Chalet »');
    expect(found.get('a')?.[0]).toContain('le SIREN est différent');
  });

  it('un SIREN manquant ne rapproche personne, mais se dit sur un même nom', () => {
    expect(warnings([row('a', 'Un', '', 'CUN'), row('b', 'Deux', '', 'CDEUX')]).size).toBe(0);
    expect(warnings([row('a', 'Le Chalet', '', 'CLECHALET-2')], [FROZEN]).get('a')?.[0]).toContain(
      'un SIREN manque',
    );
  });

  it('ne rapproche pas deux noms dont aucun code ne sort', () => {
    expect(warnings([row('a', '東京', '1', null), row('b', '大阪', '2', null)]).size).toBe(0);
  });
});
