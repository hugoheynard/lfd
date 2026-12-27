import { Injectable } from '@angular/core';

import type { TicketQr } from './qr-token';

/**
 * `withdrawn` : sa clé est retirée, plus rien de ce qu'elle a signé ne compte ;
 * `unknown_key` : la liste est plus ancienne que la clé ; `unsupported` :
 * navigateur trop ancien.
 */
export type SignatureCheck = 'genuine' | 'forged' | 'withdrawn' | 'unknown_key' | 'unsupported';

const ALGORITHM = 'Ed25519';

/**
 * **Vérifier la signature d'un billet sans réseau**, par WebCrypto, avec les
 * clés publiques chargées avec la séance.
 */
@Injectable({ providedIn: 'root' })
export class TicketVerifier {
  /** Par contenu, jamais par numéro : `check` décide d'abord si la clé compte encore. */
  private readonly keys = new Map<string, CryptoKey>();

  /** Ce navigateur sait-il vérifier un billet ? À demander avant la soirée. */
  async supported(keys: readonly { readonly kid: string; readonly spki: string }[]) {
    try {
      await Promise.all(keys.map(({ spki }) => this.key(spki)));
      return true;
    } catch {
      return false;
    }
  }

  async check(
    { kid, ticketId, signature }: TicketQr,
    keys: readonly { readonly kid: string; readonly spki: string }[],
    withdrawnKids: readonly string[] = [],
  ): Promise<SignatureCheck> {
    if (withdrawnKids.includes(kid)) {
      return 'withdrawn';
    }
    const known = keys.find((key) => key.kid === kid);
    if (known === undefined) {
      return 'unknown_key';
    }
    try {
      const signed = new TextEncoder().encode(`${kid}.${ticketId}`);
      const key = await this.key(known.spki);
      const proof = bytesOf(signature.replaceAll('-', '+').replaceAll('_', '/'));
      if (proof === null) {
        return 'forged';
      }
      return (await crypto.subtle.verify(ALGORITHM, key, proof, signed)) ? 'genuine' : 'forged';
    } catch {
      return 'unsupported';
    }
  }

  private async key(spki: string): Promise<CryptoKey> {
    const found = this.keys.get(spki);
    if (found !== undefined) {
      return found;
    }
    const bytes = bytesOf(spki);
    if (bytes === null) {
      throw new TypeError('Une clé publique de la séance est illisible.');
    }
    const key = await crypto.subtle.importKey('spki', bytes, ALGORITHM, false, ['verify']);
    this.keys.set(spki, key);
    return key;
  }
}

/** `null` : ce n'est pas du base64. */
function bytesOf(base64: string): Uint8Array<ArrayBuffer> | null {
  try {
    return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  } catch {
    return null;
  }
}
