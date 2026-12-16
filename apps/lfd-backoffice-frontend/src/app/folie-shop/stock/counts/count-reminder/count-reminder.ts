import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { FoldCalloutComponent } from 'fold-ng';

/**
 * **Les ventes et les pertes d'abord** (`plan-stock.md`, § 8) : une pièce
 * partie et pas encore saisie manque sur l'étagère. L'inventaire la retire,
 * puis sa saisie la retire une seconde fois, et le système ne peut pas le voir.
 */
@Component({
  selector: 'app-count-reminder',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldCalloutComponent],
  templateUrl: './count-reminder.html',
})
export class CountReminder {
  /** Le geste qui vient : « ouvrir », « finir ». */
  readonly before = input.required<'ouvrir' | 'finir'>();
}
