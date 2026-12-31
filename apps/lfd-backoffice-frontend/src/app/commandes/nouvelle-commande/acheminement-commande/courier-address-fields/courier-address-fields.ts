import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FoldListboxComponent } from 'fold-ng';
import type { DraftAddress } from '../../draft.store';
import type { CourierAddress } from '../state/courier-address';

/** Les champs de l'adresse livrée : le carnet d'abord, la saisie ensuite, puis le secteur. */
@Component({
  selector: 'app-courier-address-fields',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldListboxComponent],
  templateUrl: './courier-address-fields.html',
  styleUrl: './courier-address-fields.scss',
})
export class CourierAddressFields {
  readonly address = input.required<CourierAddress>();
  readonly addressBook = input.required<boolean>();
  readonly canKeepAddress = input.required<boolean>();
  readonly complementAsked = input.required<boolean>();
  readonly zonesUnread = input.required<boolean>();
  readonly addressChange = output<string>();

  protected onField(field: keyof DraftAddress, event: Event): void {
    const element = event.target;
    if (element instanceof HTMLInputElement) {
      this.address().patch(field, element.value);
    }
  }

  protected onKeep(event: Event): void {
    const element = event.target;
    if (element instanceof HTMLInputElement) {
      this.address().keep(element.checked);
    }
  }
}
