import { OBSERVED_CANCELLATION_CAUSE_LABELS } from '@lfd/contracts';
import { describe, expect, it } from 'vitest';

import { closablePreview, proposal } from './__tests__/adjustment-proposal-fixture';
import { euros } from './invoice-dossier-format';
import {
  executingSentence,
  fateSentence,
  GOODS_SENTENCES,
  OBSERVED_CANCELLATION_CAUSE_OPTIONS,
  previewMoneySentences,
  PROPOSAL_STATUS_BADGES,
  proposedSentence,
  seenAfter,
  seenBefore,
  workshopStageSentence,
  type ClosablePreview,
} from './adjustment-proposal-wording';

/** Un montant tel que l'écran l'écrit (l'espace avant « € » est insécable). */
const E = euros(4_250);
/**
 * Les mots de la validation à deux : chaque cause, étape d'atelier, sort de la
 * marchandise, règlement et sort d'une proposition se dit, et l'argent ne se
 * dit qu'à partir de ce que le serveur rend.
 */

function closable(over: Partial<ClosablePreview> = {}): ClosablePreview {
  const preview = closablePreview(over);
  if (preview.kind !== 'closable') {
    throw new Error('aperçu attendu');
  }
  return preview;
}

describe('adjustment-proposal-wording', () => {
  it('propose les trois causes, dans l’ordre du contrat', () => {
    expect(OBSERVED_CANCELLATION_CAUSE_OPTIONS.map((option) => option.label)).toEqual([
      'Ni livrée ni remise par nous',
      'Client absent',
      OBSERVED_CANCELLATION_CAUSE_LABELS.duplicate,
    ]);
  });

  it('dit jusqu’où la commande est allée, et quand elle a été colisée', () => {
    expect(workshopStageSentence(closable({ workshopStage: 'not_produced' }))).toBe(
      'Pas encore produite.',
    );
    expect(workshopStageSentence(closable({ workshopStage: 'produced' }))).toBe(
      'Produite, pas colisée.',
    );
    expect(
      workshopStageSentence(
        closable({ workshopStage: 'packed', packedAt: '2026-11-29T05:40:00.000Z' }),
      ),
    ).toBe('Colisée le 29 novembre 2026 à 6 h 40.');
  });

  it('dit ce que devient la marchandise', () => {
    expect(GOODS_SENTENCES.returned_to_stock).toContain('revient au stock');
    expect(GOODS_SENTENCES.set_aside).toContain('mise de côté');
  });

  it('dit l’avant et l’après de ce que l’auteur a vu', () => {
    expect(seenBefore({ regime: 'account', totalCents: 4_250, capturedCents: 0 })).toBe(
      `Au compte — ${E}`,
    );
    expect(seenBefore({ regime: 'paid', totalCents: 4_250, capturedCents: 4_250 })).toBe(
      `Payée par carte — ${E}, ${E} encaissés par carte`,
    );
    expect(seenAfter({ regime: 'account', totalCents: 4_250, capturedCents: 0 })).toContain(
      'ligne d’encaissement est fermée',
    );
    expect(seenAfter({ regime: 'due', totalCents: 4_250, capturedCents: 0 })).toContain(
      'paiement par carte en attente est clos',
    );
    expect(seenAfter({ regime: 'paid', totalCents: 4_250, capturedCents: 4_250 })).toContain(
      'remboursé',
    );
    expect(seenAfter({ regime: 'free', totalCents: 0, capturedCents: 0 })).toContain(
      'aucun argent ne bouge',
    );
  });

  it('dit l’argent de l’aperçu ligne par ligne, et « rien » quand rien ne bouge', () => {
    expect(previewMoneySentences(closable())).toEqual([
      'La ligne d’encaissement est fermée : la commande ne sera ni facturée, ni prélevée.',
    ]);
    expect(
      previewMoneySentences(
        closable({
          seen: { regime: 'paid', totalCents: 4_250, capturedCents: 4_250 },
          closesCollection: false,
          refundCents: 4_250,
          carriesVoucher: true,
        }),
      ),
    ).toEqual([
      `${E} seront remboursés à la carte.`,
      'Le bon de fidélité suit les règles d’une annulation.',
    ]);
    expect(
      previewMoneySentences(
        closable({
          seen: { regime: 'due', totalCents: 4_250, capturedCents: 0 },
          closesCollection: false,
        }),
      ),
    ).toEqual(['Le paiement par carte en attente est clos : le client ne pourra plus la régler.']);
    expect(
      previewMoneySentences(
        closable({
          seen: { regime: 'free', totalCents: 0, capturedCents: 0 },
          closesCollection: false,
        }),
      ),
    ).toEqual(['Aucun argent ne bouge.']);
  });

  it('nomme l’auteur, ou « vous », ou un membre de l’équipe faute de fiche', () => {
    expect(proposedSentence(proposal())).toBe(
      'Proposée par Camille Martin, le 29 novembre 2026 à 9 h 12',
    );
    expect(proposedSentence(proposal({ mine: true }))).toContain('Proposée par vous');
    expect(proposedSentence(proposal({ proposedByName: null }))).toContain(
      'par un membre de l’équipe',
    );
  });

  it('dit le sort de chaque proposition, la note d’un refus et le message d’un échec', () => {
    const decided = { decidedByName: 'Léa Roux', decidedAt: '2026-11-29T10:00:00.000Z' };
    expect(fateSentence(proposal())).toContain('une autre personne doit la valider');
    expect(fateSentence(proposal({ status: 'approved', ...decided }))).toBe(
      'Validée par Léa Roux, le 29 novembre 2026 à 11 h 00 : la commande est annulée.',
    );
    expect(
      fateSentence(proposal({ status: 'rejected', decisionNote: 'Elle est partie', ...decided })),
    ).toBe('Refusée par Léa Roux, le 29 novembre 2026 à 11 h 00 — « Elle est partie »');
    expect(fateSentence(proposal({ status: 'withdrawn', ...decided }))).toBe(
      'Retirée le 29 novembre 2026 à 11 h 00.',
    );
    expect(
      fateSentence(
        proposal({ status: 'failed', failureMessage: 'Déchargez le bac au dépôt.', ...decided }),
      ),
    ).toContain(': Déchargez le bac au dépôt.');
    expect(
      fateSentence(proposal({ status: 'executing', executingSince: '2026-11-29T10:00:00.000Z' })),
    ).toBe('Une validation est en cours depuis le 29 novembre 2026 à 11 h 00.');
  });

  it('une validation en cours dit de recharger, puis de valider de nouveau', () => {
    const sentence = executingSentence(
      proposal({ status: 'executing', executingSince: '2026-11-29T10:00:00.000Z' }),
    );
    expect(sentence).toContain('rechargez dans un instant');
    expect(sentence).toContain('validez de nouveau pour l’achever');
  });

  it('une pastille par sort', () => {
    expect(PROPOSAL_STATUS_BADGES.executing.label).toBe('Validation en cours');
    expect(PROPOSAL_STATUS_BADGES.rejected.variant).toBe('alert');
  });
});
