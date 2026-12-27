import { Component, computed, model } from '@angular/core';
import { FoldInputComponent, FoldViewToggleComponent, type FoldViewToggleOption } from 'fold-ng';

import { depositOf, type DepositDraft, type DepositKind } from '../event-deposit';

const KINDS: readonly { readonly value: DepositKind; readonly label: string }[] = [
  { value: 'none', label: 'Pas d’acompte' },
  { value: 'amount', label: 'Somme fixe' },
  { value: 'percent', label: 'Pourcentage' },
];

/** **L'acompte convenu**, facultatif : noté sur l'événement, jamais encaissé ici. */
@Component({
  selector: 'app-event-deposit-field',
  imports: [FoldInputComponent, FoldViewToggleComponent],
  templateUrl: './event-deposit-field.html',
  styleUrl: './event-deposit-field.scss',
})
export class EventDepositField {
  readonly value = model.required<DepositDraft>();

  protected readonly kinds: readonly FoldViewToggleOption[] = KINDS;
  /** Une saisie illisible se dit, un champ encore vide non. */
  protected readonly unreadable = computed(() => {
    const draft = this.value();
    const typed = draft.kind === 'amount' ? draft.amount : draft.percent;
    return typed.trim() !== '' && depositOf(draft) === undefined;
  });

  protected chooseKind(value: string): void {
    const kind = KINDS.find((entry) => entry.value === value)?.value;
    if (kind !== undefined) {
      this.value.update((draft) => ({ ...draft, kind }));
    }
  }

  protected type(change: Partial<DepositDraft>): void {
    this.value.update((draft) => ({ ...draft, ...change }));
  }
}
