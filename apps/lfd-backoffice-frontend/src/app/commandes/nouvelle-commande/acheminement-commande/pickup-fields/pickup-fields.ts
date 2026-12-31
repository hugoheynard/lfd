import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FoldListboxComponent } from 'fold-ng';
import type { PickupPoint } from '../state/pickup-point';

/** Les champs d'un retrait programmé : le point, puis son créneau. */
@Component({
  selector: 'app-pickup-fields',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldListboxComponent],
  templateUrl: './pickup-fields.html',
  styleUrl: './pickup-fields.scss',
})
export class PickupFields {
  readonly point = input.required<PickupPoint>();
  readonly pointChange = output<string>();
}
