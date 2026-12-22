import type { CounterParticularCard } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { contactLineOf, hasEmailOf, WITHOUT_EMAIL } from './particular-contact';

const CARD: CounterParticularCard = {
  id: 'u1',
  firstName: 'Jeanne',
  lastName: '',
  maskedEmail: 'j***@exemple.fr',
  maskedPhone: '06 •• •• •• 12',
  connectable: false,
  noShowCount: 0,
};

describe('particular-contact — l’e-mail facultatif se dit', () => {
  it('lit hasEmail quand le serveur le sert', () => {
    expect(hasEmailOf({ ...CARD, hasEmail: false, maskedEmail: '' })).toBe(false);
    expect(hasEmailOf({ ...CARD, hasEmail: true })).toBe(true);
  });

  it('sans hasEmail (serveur plus ancien), se fie à l’adresse masquée', () => {
    expect(hasEmailOf(CARD)).toBe(true);
    expect(hasEmailOf({ ...CARD, maskedEmail: '' })).toBe(false);
  });

  it('écrit « sans e-mail » plutôt que rien', () => {
    expect(contactLineOf({ ...CARD, hasEmail: false, maskedEmail: '' })).toBe(
      `${WITHOUT_EMAIL} · 06 •• •• •• 12`,
    );
    expect(contactLineOf(CARD)).toBe('j***@exemple.fr · 06 •• •• •• 12');
  });
});
