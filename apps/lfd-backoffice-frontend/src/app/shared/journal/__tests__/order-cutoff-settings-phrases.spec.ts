import { describe, expect, it } from 'vitest';

import { renderFact, type FactInput } from '../render-fact';

/** **L'interrupteur de l'heure limite générale** (`order_cutoff_settings.updated`, lot O3). */

function updated(payload: Readonly<Record<string, unknown>>): FactInput {
  return {
    type: 'order_cutoff_settings.updated',
    payload,
    subjectType: 'order_cutoff_settings',
    subjectId: 'orders',
    actorName: 'Colette Martin',
    actorType: 'staff',
  };
}

const sentence = (input: FactInput): string => renderFact(input).sentence.replace(/\s/gu, ' ');

describe('l’heure limite générale (order_cutoff_settings.updated)', () => {
  it('dit la désactivation et ce qui ferme encore une journée', () => {
    const input = updated({
      enabled: false,
      sameDayAllowed: false,
      previous: { enabled: true, sameDayAllowed: false },
    });

    expect(sentence(input)).toBe(
      'Colette Martin a désactivé l’heure limite générale de commande ; seuls l’arrêt du plan et les limites des articles ferment encore une journée',
    );
    expect(renderFact(input).detail).toEqual([]);
  });

  it('dit la réactivation', () => {
    expect(
      sentence(
        updated({
          enabled: true,
          sameDayAllowed: false,
          previous: { enabled: false, sameDayAllowed: false },
        }),
      ),
    ).toBe('Colette Martin a réactivé l’heure limite générale de commande');
  });

  it('une charge illisible garde une phrase neutre', () => {
    expect(sentence(updated({}))).toBe('Colette Martin a réglé le jour même');
  });

  it('dit l’ouverture du jour même', () => {
    expect(
      sentence(
        updated({
          enabled: true,
          sameDayAllowed: true,
          previous: { enabled: true, sameDayAllowed: false },
        }),
      ),
    ).toBe('Colette Martin a autorisé les commandes pour le jour même');
  });

  /** La charge du 2026-10-21 : le jour même seul, l'interrupteur étant retiré. */
  it('lit la charge sans interrupteur', () => {
    const input = updated({ sameDayAllowed: false, previous: { sameDayAllowed: true } });

    expect(sentence(input)).toBe('Colette Martin a fermé les commandes pour le jour même');
    expect(renderFact(input).detail).toEqual([]);
  });

  it('dit la limite du réassort boutique levée, sans détail résiduel', () => {
    const input = updated({
      sameDayAllowed: false,
      resupplySubjectToCutoff: false,
      previous: { sameDayAllowed: false, resupplySubjectToCutoff: true },
    });

    expect(sentence(input)).toBe('Colette Martin a levé l’heure limite pour le réassort boutique');
    expect(renderFact(input).detail).toEqual([]);
  });

  /** Lot R3a (2026-10-21) : l'interrupteur devient une heure. */
  it('dit l’heure du réassort boutique posée, sans détail résiduel', () => {
    const input = updated({
      sameDayAllowed: false,
      resupplyCutoffTime: '21:30',
      previous: { sameDayAllowed: false, resupplyCutoffTime: '20:00' },
    });

    expect(sentence(input)).toBe(
      'Colette Martin a réglé l’heure limite du réassort boutique à la veille, 21:30',
    );
    expect(renderFact(input).detail).toEqual([]);
  });

  it('dit le délai d’une relance d’un retrait en retard (2026-10-25), sans détail résiduel', () => {
    const input = updated({
      sameDayAllowed: false,
      resupplyCutoffTime: '20:00',
      pickupReminderDelayMinutes: 0,
      delayWarningDelayMinutes: 15,
      previous: {
        sameDayAllowed: false,
        resupplyCutoffTime: '20:00',
        pickupReminderDelayMinutes: 0,
        delayWarningDelayMinutes: 0,
      },
    });

    expect(sentence(input)).toBe(
      'Colette Martin a réglé « Avertir le client » à 15 min après le retard',
    );
    expect(renderFact(input).detail).toEqual([]);
  });
});

/** Les réglages du circuit du jour J (lot L3, 2026-11-02). */
describe('le circuit du jour J (order_cutoff_settings.updated)', () => {
  const CLOSED = {
    sameDayAllowed: false,
    resupplyCutoffTime: '20:00',
    pickupReminderDelayMinutes: 0,
    delayWarningDelayMinutes: 0,
    sameDayPublicAllowed: false,
    sameDayProAllowed: false,
    sameDayProOnline: false,
    sameDayProWithoutCredit: 'refuse',
    shelfHoldMinutes: 30,
  };

  it('dit chaque réglage changé, et ne laisse aucune clé sans phrase', () => {
    const input = updated({
      ...CLOSED,
      sameDayPublicAllowed: true,
      sameDayProWithoutCredit: 'payment_link',
      shelfHoldMinutes: 15,
      previous: CLOSED,
    });

    expect(sentence(input)).toBe(
      'Colette Martin a autorisé les particuliers à commander pour aujourd’hui sur le stock de la vitrine et a réglé qu’un pro sans crédit au compte, au comptoir : il reçoit un lien de paiement et a réglé à 15 min la tenue du stock par un paiement en cours',
    );
    expect(renderFact(input).detail).toEqual([]);
  });

  it('dit la sélection du jour même, posée puis levée', () => {
    const selection = { operationKeys: ['galette-2027'], skus: ['PAI-001-1'] };
    const posed = updated({
      ...CLOSED,
      sameDayPublicSelection: selection,
      previous: { ...CLOSED, sameDayPublicSelection: null },
    });
    expect(sentence(posed)).toBe(
      'Colette Martin a limité ce que les particuliers commandent pour aujourd’hui à « galette-2027 », « PAI-001-1 »',
    );
    expect(renderFact(posed).detail).toEqual([]);
    expect(
      sentence(
        updated({
          ...CLOSED,
          sameDayPublicSelection: null,
          previous: { ...CLOSED, sameDayPublicSelection: selection },
        }),
      ),
    ).toBe('Colette Martin a rouvert aux particuliers tout le catalogue pour aujourd’hui');
  });

  it('dit la fermeture aux pros en ligne', () => {
    expect(sentence(updated({ ...CLOSED, previous: { ...CLOSED, sameDayProOnline: true } }))).toBe(
      'Colette Martin a fermé aux pros la commande en ligne pour aujourd’hui',
    );
  });
});
