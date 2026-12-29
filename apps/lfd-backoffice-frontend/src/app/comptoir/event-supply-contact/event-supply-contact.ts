import { Component, model } from '@angular/core';
import type { DeliveryContact } from '@lfd/contracts';
import { FoldFieldsetComponent, FoldInputComponent } from 'fold-ng';

/**
 * **Qui reçoit la livraison** d'un événement : la personne que le livreur appelle.
 * Facultatif, mais entier : les trois champs, ou aucun.
 */
@Component({
  selector: 'app-event-supply-contact',
  imports: [FoldFieldsetComponent, FoldInputComponent],
  templateUrl: './event-supply-contact.html',
})
export class EventSupplyContact {
  readonly contact = model.required<DeliveryContact>();

  protected onField(field: keyof DeliveryContact, value: string): void {
    this.contact.update((contact) => ({ ...contact, [field]: value }));
  }
}
