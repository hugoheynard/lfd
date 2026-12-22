import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import type { FolieEventPaymentSettings } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldCheckboxComponent,
  FoldDateComponent,
  FoldElementTitleComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldNumberInputComponent,
  FoldTimeComponent,
} from 'fold-ng';

import { centsOf } from '../data/amounts';
import { cadenceLabel } from '../data/labels';
import { NEW_TEMPLATE, type RecurringDraft, type TemplateDraft } from '../data/recurring-draft';
import type { CardAccounts } from '../data/card-accounts';
import { amountErrors, rateErrors } from '../data/sale-draft';
import { PaymentFields } from '../payment-fields/payment-fields';
import { TextFields } from '../text-fields/text-fields';

interface Option {
  readonly value: string;
  readonly label: string;
}

const CADENCES = [
  { value: 1, label: 'Chaque semaine' },
  { value: 2, label: 'Toutes les 2 semaines' },
  { value: 3, label: 'Toutes les 3 semaines' },
  { value: 4, label: 'Toutes les 4 semaines' },
] as const;

/**
 * **Les réglages d'un rendez-vous**, à la création comme à la modification.
 * Aucun appel : l'hôte lit la saisie et l'envoie.
 */
@Component({
  selector: 'app-fe-recurring-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldCheckboxComponent,
    FoldDateComponent,
    FoldElementTitleComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldNumberInputComponent,
    FoldTimeComponent,
    PaymentFields,
    TextFields,
  ],
  templateUrl: './recurring-form.html',
  styleUrl: './recurring-form.scss',
})
export class RecurringForm {
  readonly draft = model.required<RecurringDraft>();
  readonly venues = input.required<readonly Option[]>();
  readonly themes = input.required<readonly Option[]>();
  readonly accounts = input.required<CardAccounts>();
  /** L'encaissement enregistré ; `null` à la création. */
  readonly savedPayment = input<FolieEventPaymentSettings | null>(null);

  protected readonly cadences = CADENCES;
  protected readonly rateErrors = rateErrors;
  protected readonly amountErrors = amountErrors;
  protected readonly cadence = computed(() => {
    const { startsOn, everyWeeks } = this.draft();
    return startsOn === ''
      ? 'Le jour de la première date fixe le jour de la semaine.'
      : `${cadenceLabel(startsOn, everyWeeks)}.`;
  });

  set(change: Partial<RecurringDraft>): void {
    this.draft.update((draft) => ({ ...draft, ...change }));
  }

  addTheme(themeId: string): void {
    this.set({ themeIds: [...this.draft().themeIds, themeId] });
  }

  setTheme(index: number, themeId: string): void {
    this.set({ themeIds: this.draft().themeIds.map((id, i) => (i === index ? themeId : id)) });
  }

  removeTheme(index: number): void {
    this.set({ themeIds: this.draft().themeIds.filter((_, i) => i !== index) });
  }

  addTicket(): void {
    this.set({ tickets: [...this.draft().tickets, NEW_TEMPLATE] });
  }

  setTicket(index: number, change: Partial<TemplateDraft>): void {
    this.set({
      tickets: this.draft().tickets.map((ticket, i) =>
        i === index ? { ...ticket, ...change } : ticket,
      ),
    });
  }

  removeTicket(index: number): void {
    this.set({ tickets: this.draft().tickets.filter((_, i) => i !== index) });
  }

  protected priceErrors(price: string) {
    return centsOf(price) === null
      ? [{ kind: 'price', message: 'Un prix en euros, au centime près : 12,50.' }]
      : [];
  }
}
