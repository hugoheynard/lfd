import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatCents } from '@lfd/b2b-ui/order';
import type {
  CounterParticularPlacedOrderResponse,
  EventSupplyLeftOutView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
} from 'fold-ng';

import { INTERNAL_VALUE_LABEL } from '../event-supply-draft';
import { EventSupplyLeftOut } from '../event-supply-left-out/event-supply-left-out';

/**
 * **La commande à l'atelier est passée** : son numéro, ce qui reste à transmettre
 * à la main, et que le client n'a rien reçu. Le retour à l'événement est le geste
 * proposé.
 */
@Component({
  selector: 'app-event-supply-placed',
  imports: [
    EventSupplyLeftOut,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    RouterLink,
  ],
  templateUrl: './event-supply-placed.html',
  styleUrl: './event-supply-placed.scss',
  host: { tabindex: '-1' },
})
export class EventSupplyPlaced {
  readonly order = input.required<CounterParticularPlacedOrderResponse>();
  readonly eventName = input.required<string>();
  readonly leftOut = input.required<readonly EventSupplyLeftOutView[]>();
  readonly finished = output<void>();

  protected readonly value = computed(
    () => `${INTERNAL_VALUE_LABEL} : ${formatCents(this.order().totalCents)} TTC`,
  );

  constructor() {
    // Le bouton cliqué a disparu avec la saisie : le clavier et l'oreille arrivent ici.
    const host = inject<ElementRef<HTMLElement>>(ElementRef);
    afterNextRender(() => host.nativeElement.focus());
  }
}
