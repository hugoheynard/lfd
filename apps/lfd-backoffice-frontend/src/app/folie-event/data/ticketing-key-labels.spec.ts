import { describe, expect, it } from 'vitest';

import { ticketingKey } from '../__tests__/ticketing-key-fixtures';
import { creationLabel, keyNumber, keyStateWords } from './ticketing-key-labels';

const AT = '2030-01-04T09:00:00.000Z';

describe('les mots d’une clé des billets', () => {
  it('dit chaque état simplement', () => {
    const words = (change: Parameters<typeof ticketingKey>[0]) => {
      const { label, detail } = keyStateWords(ticketingKey(change), 'ticket_qr');
      return detail === null ? label : `${label}, ${detail}`;
    };
    expect(words({ state: 'signing' })).toBe('Sert en ce moment');
    expect(words({ state: 'waiting', signsFrom: AT })).toMatch(
      /^Prête, servira le ven\. 4 janv\./u,
    );
    expect(words({ state: 'recognized' })).toBe('Reconnaît encore ses billets');
    expect(words({ state: 'unreadable' })).toMatch(/^Ne s’ouvre pas/u);
    expect(words({ state: 'incoherent' })).toMatch(/^Abîmée/u);
    expect(words({ state: 'withdrawn', withdrawn: { at: AT, name: 'Marie Blanc' } })).toMatch(
      /^Retirée, le ven\. 4 janv\. .* par Marie Blanc$/u,
    );
  });

  it('une clé de liens parle de liens', () => {
    const key = ticketingKey({ state: 'recognized' });
    expect(keyStateWords(key, 'access_link').label).toBe('Reconnaît encore ses liens');
  });

  it('nomme l’auteur, le serveur, ou une fiche disparue', () => {
    expect(creationLabel(ticketingKey())).toMatch(/par le serveur$/u);
    const by = (name: string | null) =>
      creationLabel(ticketingKey({ createdBy: { by: 'staff', name } }));
    expect(by('Marie Blanc')).toMatch(/par Marie Blanc$/u);
    expect(by(null)).toMatch(/fiche n’existe plus$/u);
  });

  it('ne montre que huit caractères du numéro', () => {
    expect(keyNumber('01JGABCDEFGHJK')).toBe('01JGABCD');
  });
});
