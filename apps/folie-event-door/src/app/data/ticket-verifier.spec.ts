import { beforeAll, describe, expect, it } from 'vitest';

import { ticketQrOf } from './qr-token';
import { TicketVerifier } from './ticket-verifier';

const ALGORITHM = 'Ed25519';
const base64 = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes)));

let keys: CryptoKeyPair;
let known: { kid: string; spki: string }[];

beforeAll(async () => {
  const pair = await crypto.subtle.generateKey(ALGORITHM, true, ['sign', 'verify']);
  if (!('publicKey' in pair)) {
    throw new Error('Une paire de clés est attendue.');
  }
  keys = pair;
  known = [{ kid: 'k1', spki: base64(await crypto.subtle.exportKey('spki', keys.publicKey)) }];
});

/** Un QR signé comme le serveur le signe (`ed25519-ticket-signer.ts`). */
async function signed(payload: string): Promise<string> {
  const proof = await crypto.subtle.sign(
    ALGORITHM,
    keys.privateKey,
    new TextEncoder().encode(payload),
  );
  const url = base64(proof).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
  return `${payload}.${url}`;
}

const check = (text: string) => {
  const ticket = ticketQrOf(text);
  return ticket === null ? 'not_a_ticket' : new TicketVerifier().check(ticket, known);
};

describe('la signature d’un billet', () => {
  it('reconnaît le nôtre, et rien d’autre', async () => {
    const ours = await signed('k1.01ABC');
    expect(await check(ours)).toBe('genuine');
    expect(await check(` ${ours}\n`)).toBe('genuine');
    // La signature d'un billet ne vaut pas pour son voisin.
    expect(await check(ours.replace('01ABC', '01ABD'))).toBe('forged');
    expect(await check('k1.01ABC.AAAA')).toBe('forged');
    expect(await check('k1.01ABC.A')).toBe('forged');
    expect(await check(await signed('k2.01ABC'))).toBe('unknown_key');
  });

  it('une clé déjà servie puis retirée ne reconnaît plus rien', async () => {
    const verifier = new TicketVerifier();
    const ours = ticketQrOf(await signed('k1.01ABC'));
    if (ours === null) {
      throw new Error('Un billet est attendu.');
    }
    expect(await verifier.check(ours, known)).toBe('genuine');
    expect(await verifier.check(ours, known, ['k1'])).toBe('withdrawn');
    expect(await verifier.check(ours, [], ['k1'])).toBe('withdrawn');
    expect(await verifier.check(ours, [])).toBe('unknown_key');
  });

  it.each([
    'https://folie-events.com/evenements/annees-80',
    '4006381333931',
    '',
    'k1.01ABC',
    'a.b.c.d',
    `k1.01ABC.${'A'.repeat(600)}`,
  ])('« %s » n’est pas un billet', async (text) => {
    expect(await check(text)).toBe('not_a_ticket');
  });

  it('dit si ce navigateur sait contrôler un billet', async () => {
    expect(await new TicketVerifier().supported(known)).toBe(true);
    expect(await new TicketVerifier().supported([{ kid: 'k1', spki: 'AAAA' }])).toBe(false);
  });
});
