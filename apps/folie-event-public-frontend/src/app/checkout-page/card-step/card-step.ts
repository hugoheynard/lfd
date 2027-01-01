import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FoldButtonComponent, FoldCalloutComponent, FoldLoadingStateComponent } from 'fold-ng';

import { formatPrice } from '../../shared/format';
import {
  CardDesk,
  type CardProgress,
  type CardSent,
  type MountedCard,
} from '../../shared/purchase/card-desk';
import { PurchaseApi, type SelectionKey } from '../../shared/purchase/purchase-api';
import { refusalOf } from '../../shared/refusal';

/**
 * **La carte.** Avant de la montrer, et après chaque essai, l'issue se relit
 * chez le prestataire : une page rechargée au mauvais moment, ou une coupure
 * pendant la confirmation, ne repropose jamais de payer ce qui l'est déjà.
 */
@Component({
  selector: 'app-card-step',
  imports: [FoldButtonComponent, FoldCalloutComponent, FoldLoadingStateComponent],
  template: `
    <h2>Paiement</h2>
    @if (changedAmount()) {
      <fold-callout variant="alert" announce data-changed-amount>
        Le montant a changé depuis l’étape précédente : {{ amount() }} seront débités.
      </fold-callout>
    }
    @if (failure(); as message) {
      <fold-callout variant="alert" announce data-refusal>{{ message }}</fold-callout>
    }
    @if (unavailable()) {
      <button foldButton type="button" emphasis="outline" intent="neutral" (click)="start()">
        Réessayer
      </button>
    } @else if (amount() === null) {
      <fold-loading />
    }
    <form [hidden]="!shown()" (submit)="$event.preventDefault(); pay()">
      <div #card></div>
      <button
        foldButton
        type="submit"
        intent="primary"
        size="xl"
        block
        [loading]="paying()"
        data-pay
      >
        Payer {{ amount() }}
      </button>
    </form>
  `,
  styles: `
    :host,
    form:not([hidden]) {
      display: grid;
      gap: var(--fold-space-md);
    }

    h2 {
      margin: 0;
    }
  `,
})
export class CardStep {
  private readonly api = inject(PurchaseApi);
  private readonly desk = inject(CardDesk);
  private readonly host = viewChild.required<ElementRef<HTMLElement>>('card');

  readonly key = input.required<SelectionKey>();
  /** Le total que l'écran montrait : l'API peut en débiter un autre, il faut le dire. */
  readonly seenTotalCents = input.required<number>();
  /** Débité, ou on ne le sait pas : la page relit l'API, sans carte. */
  readonly sent = output<CardSent>();
  /** L'API ne veut plus de ce paiement : la sélection est à relire. */
  readonly closed = output();

  private mounted: MountedCard | null = null;
  private readonly amountCents = signal<number | null>(null);
  protected readonly amount = computed(() => {
    const cents = this.amountCents();
    return cents === null ? null : formatPrice(cents);
  });
  protected readonly changedAmount = computed(() => {
    const cents = this.amountCents();
    return cents !== null && cents !== this.seenTotalCents();
  });
  protected readonly shown = signal(false);
  protected readonly paying = signal(false);
  protected readonly unavailable = signal(false);
  protected readonly failure = signal<string | null>(null);

  constructor() {
    afterNextRender(() => void this.start());
  }

  protected async start(): Promise<void> {
    this.unavailable.set(false);
    this.failure.set(null);
    try {
      const { amountCents, collection } = await this.api.pay(this.key());
      this.amountCents.set(amountCents);
      this.mounted = await this.desk.open(collection);
    } catch (error) {
      this.failure.set(refusalOf(error));
      this.unavailable.set(true);
      this.closed.emit();
      return;
    }
    if (this.mounted === null) {
      this.failure.set('Le formulaire de carte ne se charge pas. Rien n’a été débité.');
      this.unavailable.set(true);
      return;
    }
    const progress = await this.mounted.progress();
    if (progress !== 'to_pay') {
      this.leave(progress);
      return;
    }
    this.mounted.show(this.host().nativeElement);
    this.shown.set(true);
  }

  protected async pay(): Promise<void> {
    if (this.mounted === null || this.paying()) {
      return;
    }
    this.paying.set(true);
    this.failure.set(null);
    const { progress, message } = await this.mounted.pay();
    this.paying.set(false);
    if (progress === 'to_pay') {
      this.failure.set(message ?? 'Le paiement n’est pas terminé. Rien n’a été débité.');
      return;
    }
    this.shown.set(false);
    this.leave(progress);
  }

  private leave(progress: Exclude<CardProgress, 'to_pay'>): void {
    if (progress === 'cancelled') {
      this.closed.emit();
    } else {
      this.sent.emit(progress);
    }
  }
}
