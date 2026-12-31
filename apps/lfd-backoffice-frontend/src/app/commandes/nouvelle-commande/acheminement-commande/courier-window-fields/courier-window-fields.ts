import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { FoldListboxComponent, FoldTimeComponent, FoldViewToggleComponent } from 'fold-ng';
import type { CourierDeadline } from '../state/courier-deadline';
import type { CourierSlots } from '../state/courier-slots';
import type { CourierTiming } from '../state/courier-timing';
import type { CourierWindow } from '../state/courier-window';

/** Les champs de l'heure d'une livraison : échéance, créneau ou heure fixe. */
@Component({
  selector: 'app-courier-window-fields',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldListboxComponent, FoldTimeComponent, FoldViewToggleComponent],
  templateUrl: './courier-window-fields.html',
  styleUrl: './courier-window-fields.scss',
})
export class CourierWindowFields {
  readonly window = input.required<CourierWindow>();
  readonly timing = input.required<CourierTiming>();
  readonly deadline = input.required<CourierDeadline>();
  readonly slots = input.required<CourierSlots>();
}
