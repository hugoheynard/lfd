import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FoldListboxComponent, FoldTimeComponent, FoldViewToggleComponent } from 'fold-ng';
import type { PickupPoint } from '../state/pickup-point';
import type { ShelfPickup } from '../state/shelf-pickup';

/** Les champs d'un retrait pris sur le stock de la vitrine. */
@Component({
  selector: 'app-shelf-pickup-fields',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldListboxComponent, FoldTimeComponent, FoldViewToggleComponent],
  templateUrl: './shelf-pickup-fields.html',
  styleUrl: './shelf-pickup-fields.scss',
})
export class ShelfPickupFields {
  readonly point = input.required<PickupPoint>();
  readonly shelf = input.required<ShelfPickup>();
  readonly pointChange = output<string>();
}
