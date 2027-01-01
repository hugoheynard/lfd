import { DOCUMENT } from '@angular/common';
import { Component, computed, inject, input, signal } from '@angular/core';
import { FoldButtonComponent, FoldCalloutComponent, FoldInputComponent } from 'fold-ng';

import type { ChosenSeats } from '../registration-form/registration-form';
import { Gesture } from '../shared/gesture';
import { SeatKeeping } from '../shared/purchase/seat-keeping';

/**
 * **Garder des places payantes**, puis aller les payer. On quitte la page par
 * un chargement complet : la politique de sécurité est celle du document, et
 * seule `/achat` admet le prestataire de carte.
 */
@Component({
  selector: 'app-purchase-form',
  imports: [FoldButtonComponent, FoldCalloutComponent, FoldInputComponent],
  template: `
    <form (submit)="$event.preventDefault(); submit()">
      <h3>Tes coordonnées</h3>
      <fold-input label="Nom" size="lg" autocomplete="name" required [(value)]="name" />
      <fold-input
        label="E-mail"
        size="lg"
        type="email"
        autocomplete="email"
        required
        hint="Tes billets et ta facture arrivent à cette adresse."
        [(value)]="email"
      />
      @if (notKept()) {
        <fold-callout variant="alert" announce data-not-kept>
          Nous n’avons pas pu garder ces places pour cette adresse. Tu as peut-être déjà le nombre
          maximum de billets pour cette soirée.
        </fold-callout>
      } @else if (gesture.refusal(); as message) {
        <fold-callout variant="alert" announce data-refusal>{{ message }}</fold-callout>
      }
      <button
        foldButton
        type="submit"
        intent="primary"
        size="xl"
        block
        [disabled]="!ready()"
        [loading]="gesture.busy()"
        data-keep
      >
        Garder mes places
      </button>
      <p>Le total s’affiche à l’étape suivante, avant de payer.</p>
    </form>
  `,
  styles: `
    form {
      display: grid;
      gap: var(--fold-space-md);
    }

    h3,
    p {
      margin: 0;
    }
  `,
})
export class PurchaseForm {
  private readonly seating = inject(SeatKeeping);
  private readonly document = inject(DOCUMENT);
  protected readonly gesture = new Gesture();

  readonly slug = input.required<string>();
  readonly seats = input.required<ChosenSeats>();

  protected readonly name = signal('');
  protected readonly email = signal('');
  protected readonly notKept = signal(false);
  protected readonly ready = computed(
    () => this.name().trim() !== '' && this.email().includes('@'),
  );

  protected async submit(): Promise<void> {
    if (!this.ready()) {
      return;
    }
    this.notKept.set(false);
    const buyer = { name: this.name().trim(), email: this.email().trim() };
    await this.gesture.run(async () => {
      const outcome = await this.seating.keep(this.slug(), buyer, this.seats());
      if (outcome === 'refused') {
        this.notKept.set(true);
        return;
      }
      this.document.location.assign(`/achat#${this.slug()}`);
    });
  }
}
