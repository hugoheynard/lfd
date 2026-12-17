import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import type { OrderAccess } from '@lfd/backoffice-contracts';
import { FoldButtonComponent, FoldSelectComponent } from 'fold-ng';

import { accessChangeMessage, ORDER_ACCESS_CHOICES, orderAccessOf } from '../order-access';

/**
 * **Qui peut commander cet article** — la cellule du Catalogue publié
 * (`documentation/catalogue/plan-qui-peut-commander.md`).
 *
 * Choisir n'écrit rien : la cellule dit d'abord ce que le choix va faire, et
 * le geste part sur « Appliquer ». Ouvrir à tous une recette faite pour un
 * client se voit en boutique à l'instant.
 */
@Component({
  selector: 'app-order-access-cell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldSelectComponent],
  templateUrl: './order-access-cell.html',
  styleUrl: './order-access-cell.scss',
})
export class OrderAccessCell {
  readonly access = input.required<OrderAccess>();
  /** Le nom de l'article, pour nommer le contrôle à l'oreille. */
  readonly name = input.required<string>();
  /** Les comptes réservataires — `null` sans le droit de les lire. */
  readonly accounts = input<number | null>(null);
  readonly busy = input(false);

  readonly changed = output<OrderAccess>();

  protected readonly choices = ORDER_ACCESS_CHOICES;
  /** Le choix en cours ; une relecture de l'article le remet sur la valeur servie. */
  protected readonly draft = linkedSignal<string>(() => this.access());
  protected readonly message = computed(() => {
    const next = orderAccessOf(this.draft());
    return next === null || next === this.access()
      ? null
      : accessChangeMessage(next, this.access(), this.accounts());
  });

  protected cancel(): void {
    this.draft.set(this.access());
  }

  protected apply(): void {
    const next = orderAccessOf(this.draft());
    if (next !== null) {
      this.changed.emit(next);
    }
  }
}
