import { Component, computed, input, output } from '@angular/core';
import type { InvoiceRecapRowView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldDropdownComponent,
  FoldDropdownItemComponent,
  FoldPopoverTriggerDirective,
} from 'fold-ng';

import { type SettlementGesture, settlementGestureOf } from '../recap-gestures';

/** **Les actions d'une pièce** : son PDF, son historique, et le geste de règlement qui a un sens. */
@Component({
  selector: 'app-recap-row-menu',
  imports: [
    FoldButtonComponent,
    FoldDropdownComponent,
    FoldDropdownItemComponent,
    FoldPopoverTriggerDirective,
  ],
  templateUrl: './recap-row-menu.html',
})
export class RecapRowMenu {
  readonly row = input.required<InvoiceRecapRowView>();
  /** Déclarer demande l'écriture ; sans elle, le menu se lit seulement. */
  readonly canDeclare = input(false);
  readonly busy = input(false);
  readonly download = output();
  readonly history = output();
  readonly settle = output<SettlementGesture>();

  protected readonly label = computed(() => `Actions pour ${this.row().number}`);
  protected readonly gesture = computed(() =>
    this.canDeclare() ? settlementGestureOf(this.row()) : null,
  );
}
