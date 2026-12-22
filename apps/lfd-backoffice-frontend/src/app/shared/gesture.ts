import { signal } from '@angular/core';
import { httpErrorMessage } from '@lfd/endpoints';

/**
 * **Un envoi à la fois, et son refus gardé sous les yeux.** Le message est
 * celui de l'API, qui nomme le cas et la sortie ; `fallback` ne sert que si elle
 * n'en dit rien.
 */
export class Gesture {
  private readonly sending = signal(false);
  private readonly refused = signal<string | null>(null);

  readonly busy = this.sending.asReadonly();
  readonly refusal = this.refused.asReadonly();

  /** `true` si l'envoi a abouti. */
  async run(fallback: string, send: () => Promise<void>): Promise<boolean> {
    if (this.sending()) {
      return false;
    }
    this.sending.set(true);
    this.refused.set(null);
    try {
      await send();
      return true;
    } catch (error) {
      this.refused.set(httpErrorMessage(error, fallback));
      return false;
    } finally {
      this.sending.set(false);
    }
  }
}
