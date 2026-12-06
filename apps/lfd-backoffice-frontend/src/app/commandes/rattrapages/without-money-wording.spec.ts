import { describe, expect, it } from 'vitest';

import {
  CORRECTION_ACT,
  proposal,
  SUBSTITUTION_ACT,
  SUPPLEMENT_ACT,
} from '../../comptabilite/__tests__/adjustment-proposal-fixture';
import { fateSentence } from './adjustment-proposal-wording';
import { proposalConfirmMessage, proposalWithoutMoneyLine } from './without-money-wording';

/**
 * Une proposition sur une offerte ou une interne (voir
 * `commandes-a-zero-et-offertes.md`, § 6) : la confirmation, la carte et
 * le sort disent « sans argent », jamais « la facture suivra ». Une commande
 * qui paie garde ses mots.
 */
describe('les mots d’une proposition sans argent', () => {
  it('la confirmation dit « sans argent » pour chaque geste du livré', () => {
    for (const act of [CORRECTION_ACT, SUPPLEMENT_ACT, SUBSTITUTION_ACT]) {
      const message = proposalConfirmMessage(proposal({ act, withoutMoney: 'offered' }));
      expect(message).toContain('sans argent');
      expect(message).not.toContain('facture suivra');
      expect(message).not.toContain('même facture');
    }
  });

  it('une commande qui paie garde « la facture suivra »', () => {
    expect(proposalConfirmMessage(proposal({ act: CORRECTION_ACT }))).toContain(
      'la facture suivra',
    );
  });

  it('la ligne de la carte nomme l’offerte ou l’interne, et rien pour une annulation', () => {
    expect(
      proposalWithoutMoneyLine(proposal({ act: CORRECTION_ACT, withoutMoney: 'offered' })),
    ).toContain('commande offerte');
    expect(
      proposalWithoutMoneyLine(proposal({ act: SUPPLEMENT_ACT, withoutMoney: 'in_house' })),
    ).toContain('commande interne');
    expect(proposalWithoutMoneyLine(proposal({ withoutMoney: 'offered' }))).toBeNull();
    expect(proposalWithoutMoneyLine(proposal({ act: CORRECTION_ACT }))).toBeNull();
  });

  it('le sort d’une validée sans argent ne dit pas que la facture suit', () => {
    const decided = { decidedByName: 'Léa Roux', decidedAt: '2026-11-29T10:00:00.000Z' };
    const fate = fateSentence(
      proposal({ act: CORRECTION_ACT, status: 'approved', withoutMoney: 'offered', ...decided }),
    );
    expect(fate).toContain('sans argent');
    expect(fate).not.toContain('la facture suit');
  });
});
