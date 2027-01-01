import { Component, computed, inject, signal } from '@angular/core';
import { FoldButtonComponent, FoldCalloutComponent, FoldInputComponent } from 'fold-ng';

import { Gesture } from '../shared/gesture';
import { PublicApi } from '../shared/public-api';

/**
 * **Retrouver mes billets** : une adresse, et ses liens repartent par e-mail.
 * La réponse est la même que l'adresse ait des billets ou non.
 */
@Component({
  selector: 'app-lost-tickets-page',
  imports: [FoldButtonComponent, FoldCalloutComponent, FoldInputComponent],
  template: `
    <main>
      <h1>Retrouver mes billets</h1>
      @if (sentTo(); as address) {
        <fold-callout variant="success" announce data-sent>
          Si {{ address }} a des billets à venir, leur lien vient de partir. Regarde aussi dans les
          indésirables.
        </fold-callout>
      } @else {
        <form (submit)="$event.preventDefault(); submit()">
          <fold-input
            label="E-mail"
            size="lg"
            type="email"
            autocomplete="email"
            required
            hint="L’adresse donnée en réservant."
            [(value)]="email"
          />
          @if (gesture.refusal(); as message) {
            <fold-callout variant="alert" announce data-refusal>{{ message }}</fold-callout>
          }
          <button
            foldButton
            type="submit"
            intent="primary"
            [disabled]="!ready()"
            [loading]="gesture.busy()"
          >
            Recevoir mon lien
          </button>
        </form>
      }
    </main>
  `,
  styles: `
    main {
      max-width: 32rem;
      margin: 0 auto;
      padding: var(--fold-space-lg);
    }

    form {
      display: grid;
      gap: var(--fold-space-md);
    }
  `,
})
export class LostTicketsPage {
  private readonly api = inject(PublicApi);
  protected readonly gesture = new Gesture();

  protected readonly email = signal('');
  protected readonly sentTo = signal<string | null>(null);
  protected readonly ready = computed(() => this.email().includes('@'));

  protected async submit(): Promise<void> {
    const email = this.email().trim();
    if (
      this.ready() &&
      (await this.gesture.run(() => this.api.requestTicketLinks({ email, language: 'fr' })))
    ) {
      this.sentTo.set(email);
    }
  }
}
