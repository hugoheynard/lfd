import { inject, signal } from '@angular/core';
import { httpErrorMessage } from '@lfd/endpoints';

import { NotifyService } from '../../../notify.service';

/**
 * **Les gestes d'une page** : un envoi à la fois (un second clic ne part
 * pas), et le refus de l'API montré tel quel. À créer dans un contexte
 * d'injection.
 */
export class PageGestures {
  private readonly notify = inject(NotifyService);
  private readonly sending = signal(false);
  readonly busy = this.sending.asReadonly();

  /** @returns `true` si le geste a abouti. */
  async run(success: string, fallback: string, gesture: () => Promise<unknown>): Promise<boolean> {
    if (this.sending()) {
      return false;
    }
    this.sending.set(true);
    try {
      await gesture();
      this.notify.success(success);
      return true;
    } catch (error) {
      this.notify.refused(error, fallback);
      return false;
    } finally {
      this.sending.set(false);
    }
  }
}

/**
 * **Le geste d'un panneau** : le refus reste dans le panneau, sous les yeux de
 * qui doit corriger sa saisie, et le panneau reste ouvert.
 */
export class PanelGesture {
  private readonly sending = signal(false);
  private readonly refused = signal<string | null>(null);
  readonly busy = this.sending.asReadonly();
  readonly refusal = this.refused.asReadonly();

  async run(fallback: string, gesture: () => Promise<void>): Promise<void> {
    if (this.sending()) {
      return;
    }
    this.sending.set(true);
    this.refused.set(null);
    try {
      await gesture();
    } catch (error) {
      this.refused.set(httpErrorMessage(error, fallback));
    } finally {
      this.sending.set(false);
    }
  }

  /** Ce qui causait le refus est levé : il ne dit plus rien de vrai. */
  dismiss(): void {
    this.refused.set(null);
  }
}
