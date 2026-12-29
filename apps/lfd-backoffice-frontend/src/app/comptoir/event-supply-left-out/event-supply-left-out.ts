import { Component, input } from '@angular/core';
import type { EventSupplyLeftOutView } from '@lfd/backoffice-contracts';
import { FoldCalloutComponent } from 'fold-ng';

import { leftOutLabel, leftOutReasonLabel } from '../event-supply-draft';

/**
 * **Ce que la commande ne porte pas** : chaque ligne du bon à transmettre au
 * fournil à la main, avec sa raison. Montré avant de valider, rappelé après.
 */
@Component({
  selector: 'app-event-supply-left-out',
  imports: [FoldCalloutComponent],
  templateUrl: './event-supply-left-out.html',
  styleUrl: './event-supply-left-out.scss',
})
export class EventSupplyLeftOut {
  readonly lines = input.required<readonly EventSupplyLeftOutView[]>();

  protected readonly labelOf = leftOutLabel;
  protected readonly reasonOf = leftOutReasonLabel;
}
