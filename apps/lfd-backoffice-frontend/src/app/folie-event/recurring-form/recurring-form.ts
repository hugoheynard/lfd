import { ChangeDetectionStrategy, Component, computed, input, model, signal } from '@angular/core';
import type { FolieEventPaymentSettings } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldCheckboxComponent,
  FoldElementTitleComponent,
  FoldInlineConfirmComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldNumberInputComponent,
  type FoldTabItem,
  FoldTabPanelComponent,
  FoldTabsComponent,
} from 'fold-ng';

import { narrowViewport } from '../../shared/viewport/narrow-viewport';
import { centsOf } from '../data/amounts';
import { weekdayOf } from '../data/week';
import { slotsLabel } from '../data/labels';
import {
  incompleteParts,
  NEW_TEMPLATE,
  type RecurringDraft,
  type RecurringPart,
  type TemplateDraft,
} from '../data/recurring-draft';
import type { CardAccounts } from '../data/card-accounts';
import { amountErrors, rateErrors } from '../data/sale-draft';
import { DayRanges } from '../day-ranges/day-ranges';
import { PaymentFields } from '../payment-fields/payment-fields';
import { PosterField } from '../poster-field/poster-field';
import { RecurringSlots } from '../recurring-slots/recurring-slots';
import { TextFields } from '../text-fields/text-fields';

interface Option {
  readonly value: string;
  readonly label: string;
}

const TABS: readonly FoldTabItem<RecurringPart>[] = [
  { key: 'evenement', label: 'L’événement', icon: 'info' },
  { key: 'creneaux', label: 'Créneaux', icon: 'calendar' },
  { key: 'billetterie', label: 'Billetterie', icon: 'tag' },
];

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
    DayRanges,
    FoldButtonComponent,
    FoldCardComponent,
    FoldCheckboxComponent,
    FoldElementTitleComponent,
    FoldInlineConfirmComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldNumberInputComponent,
    FoldTabPanelComponent,
    FoldTabsComponent,
    PaymentFields,
    PosterField,
    RecurringSlots,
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

  protected readonly narrow = narrowViewport();
  readonly part = signal<RecurringPart>('evenement');
  /** Un point sur l'onglet où il manque quelque chose. */
  protected readonly tabs = computed<readonly FoldTabItem<RecurringPart>[]>(() => {
    const missing = incompleteParts(this.draft(), this.savedPayment());
    return TABS.map((tab) =>
      missing.has(tab.key)
        ? { ...tab, dot: 'warning' as const, dotLabel: 'il manque quelque chose' }
        : tab,
    );
  });

  protected readonly cadences = CADENCES;
  protected readonly rateErrors = rateErrors;
  protected readonly amountErrors = amountErrors;
  /** « lun–ven 17:30 · mer 09:30 », tant qu'il y a un jour à dire. */
  protected readonly said = computed(() => {
    const { slots, everyWeeks } = this.draft();
    const held = slots.filter(({ weekdays }) => weekdays.length > 0);
    return held.length === 0 ? undefined : slotsLabel(held, everyWeeks);
  });

  set(change: Partial<RecurringDraft>): void {
    this.draft.update((draft) => ({ ...draft, ...change }));
  }

  /** Le seul créneau encore sans jour prend celui de la première date. */
  setPeriods(periods: RecurringDraft['periods']): void {
    const [slot, ...others] = this.draft().slots;
    const first = periods[0]?.startsOn ?? '';
    const untouched = slot !== undefined && others.length === 0 && slot.weekdays.length === 0;
    this.set({
      periods,
      ...(untouched && first !== '' ? { slots: [{ ...slot, weekdays: [weekdayOf(first)] }] } : {}),
    });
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
