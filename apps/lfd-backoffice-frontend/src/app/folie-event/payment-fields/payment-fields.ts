import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import type {
  FolieEventLatePaymentPolicy,
  FolieEventPaymentSettings,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldNumberInputComponent,
} from 'fold-ng';

import type { CardAccounts } from '../data/card-accounts';
import {
  MAX_HOLD_MINUTES,
  MIN_HOLD_MINUTES,
  NO_ACCOUNT,
  type PaymentDraft,
} from '../data/payment-draft';
import { rateErrors } from '../data/sale-draft';

const POLICIES: readonly { value: FolieEventLatePaymentPolicy; label: string }[] = [
  { value: 'refund', label: 'Rembourser l’acheteur' },
  { value: 'overbook', label: 'Donner les billets quand même, au-delà des places prévues' },
];

/**
 * **Les champs de l'encaissement**, les mêmes pour un événement et pour un
 * rendez-vous. Aucun envoi : l'hôte lit la saisie. Un compte déjà choisi qui
 * n'est plus prêt reste proposé, et le dit.
 */
@Component({
  selector: 'app-fe-payment-fields',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldNumberInputComponent,
  ],
  templateUrl: './payment-fields.html',
  styleUrl: './payment-fields.scss',
})
export class PaymentFields {
  readonly draft = model.required<PaymentDraft>();
  readonly editable = input(true);
  /** Ce qui est enregistré ; `null` : rien encore. */
  readonly saved = input<FolieEventPaymentSettings | null>(null);
  readonly accounts = input.required<CardAccounts>();

  protected readonly policies = POLICIES;
  protected readonly minHold = MIN_HOLD_MINUTES;
  protected readonly maxHold = MAX_HOLD_MINUTES;
  protected readonly vatErrors = computed(() => rateErrors(this.draft().vatRate));
  readonly accountOptions = computed(() => {
    const ready = this.accounts().ready();
    const held = this.saved()?.cardAccount ?? null;
    const options = (ready ?? []).map((name) => ({ value: name, label: name }));
    if (held !== null && !options.some(({ value }) => value === held)) {
      options.push({ value: held, label: ready === null ? held : `${held} (pas prêt)` });
    }
    return [{ value: NO_ACCOUNT, label: 'Aucun' }, ...options];
  });

  set(change: Partial<PaymentDraft>): void {
    this.draft.update((draft) => ({ ...draft, ...change }));
  }
}
