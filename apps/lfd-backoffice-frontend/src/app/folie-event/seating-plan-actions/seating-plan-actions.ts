import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FoldButtonComponent } from 'fold-ng';

/**
 * Les actions en tête du plan de table. À part de la page, parce que celle-ci ne
 * peut pas importer `RouterLink` : il se poserait aussi sur son `fold-back-link`.
 */
@Component({
  selector: 'app-fe-seating-plan-actions',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, RouterLink],
  templateUrl: './seating-plan-actions.html',
  styleUrl: './seating-plan-actions.scss',
})
export class SeatingPlanActions {
  readonly eventId = input.required<string>();
  readonly sessionId = input.required<string>();
  /** Le lieu, pour qui peut arranger les tables ; `null` : pas d'accès à sa bibliothèque. */
  readonly venueId = input<string | null>(null);
  readonly busy = input(false);

  readonly settingsAsked = output();
}
