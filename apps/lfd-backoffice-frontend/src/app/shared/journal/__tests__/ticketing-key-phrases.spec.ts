import { describe, expect, it } from 'vitest';

import { renderFact } from '../render-fact';

function sentence(gesture: 'rotated' | 'withdrawn', payload: Record<string, unknown>): string {
  return renderFact({
    type: `folie_event_ticketing_key.${gesture}`,
    payload: { subjectLabel: '01JGABCD', ...payload },
    subjectType: 'folie_event_ticketing_key',
    subjectId: '01JGABCDEFGHJKMNPQRSTVWXYZ',
    actorName: 'Marie Blanc',
    actorType: 'staff',
  }).sentence.replace(/\s/gu, ' ');
}

describe('les clés des billets au journal', () => {
  it('dit la clé neuve, ce qu’elle signe, et quand elle sert', () => {
    expect(
      sentence('rotated', { purpose: 'ticket_qr', signsFrom: '2030-01-04T09:00:00.000Z' }),
    ).toBe(
      'Marie Blanc a changé la clé du QR des billets : la clé « 01JGABCD » sert à partir du 4 janvier 2030 à 10:00',
    );
  });

  it('dit le retrait, et la clé neuve seulement s’il y en a une', () => {
    expect(sentence('withdrawn', { purpose: 'access_link', replaced: true })).toBe(
      'Marie Blanc a retiré la clé « 01JGABCD » des liens envoyés par e-mail, remplacée aussitôt par une neuve',
    );
    expect(sentence('withdrawn', { purpose: 'ticket_qr', replaced: false })).toBe(
      'Marie Blanc a retiré la clé « 01JGABCD » du QR des billets',
    );
  });
});
