import { Component, computed, input } from '@angular/core';
import type { EventPurchaseOrderChange } from '@lfd/backoffice-contracts';

import { changeSentence } from '../event-purchase-orders';

/** **Les écarts entre deux états d'un bon**, un par ligne : ajouté, retiré, avant → après. */
@Component({
  selector: 'app-event-purchase-order-changes',
  templateUrl: './event-purchase-order-changes.html',
  styleUrl: './event-purchase-order-changes.scss',
})
export class EventPurchaseOrderChanges {
  readonly changes = input.required<readonly EventPurchaseOrderChange[]>();
  /** Ce que la liste compare, pour qui l'écoute. */
  readonly label = input.required<string>();

  protected readonly sentences = computed(() => this.changes().map(changeSentence));
}
