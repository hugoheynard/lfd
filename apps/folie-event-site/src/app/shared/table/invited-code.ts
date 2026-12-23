import { DOCUMENT } from '@angular/common';
import { inject, Injectable } from '@angular/core';

const KEY = 'folie-event:invitation';
/** La forme d'un code de tablée : ni 0, ni O, ni 1, ni I, ni L. */
const CODE = /^[2-9A-HJKMNP-Z]{8}$/u;
const HALF = 4;

/** Le code tel qu'on le tape, sans espace ni tiret ; `null` : ce n'en est pas un. */
export function readCode(typed: string): string | null {
  const code = typed.replace(/[\s-]/gu, '').toUpperCase();
  return CODE.test(code) ? code : null;
}

/** « ABCD-2345 » : deux moitiés se dictent mieux. L'API ignore le tiret. */
export const spellCode = (code: string): string => `${code.slice(0, HALF)}-${code.slice(HALF)}`;

/**
 * **Le code reçu d'un ami, le temps de cet onglet** : il préremplit « Rejoindre
 * des amis » si les billets s'ouvrent dans le même onglet. Il ne va jamais dans
 * un stockage durable : ailleurs, l'ami le recopie du message, qui le porte.
 */
@Injectable({ providedIn: 'root' })
export class InvitedCode {
  private readonly window = inject(DOCUMENT).defaultView;

  keep(code: string): void {
    try {
      this.window?.sessionStorage.setItem(KEY, code);
    } catch {
      // Stockage refusé : le code reste dans le message.
    }
  }

  read(): string | null {
    try {
      return readCode(this.window?.sessionStorage.getItem(KEY) ?? '');
    } catch {
      return null;
    }
  }

  forget(): void {
    try {
      this.window?.sessionStorage.removeItem(KEY);
    } catch {
      // Stockage refusé : il n'y avait rien.
    }
  }
}
