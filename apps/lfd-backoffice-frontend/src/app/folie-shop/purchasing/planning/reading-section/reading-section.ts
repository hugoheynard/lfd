import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { FoldButtonComponent, FoldEmptyStateComponent, FoldLoadingStateComponent } from 'fold-ng';

import type { Reading } from '../data/reading';

/**
 * **Le chargement et le refus d'une lecture** ; lue, le contenu projeté. Aucun
 * appel à lui : l'écran crée la lecture.
 */
@Component({
  selector: 'app-reading-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldEmptyStateComponent, FoldLoadingStateComponent],
  templateUrl: './reading-section.html',
  styleUrl: './reading-section.scss',
})
export class ReadingSection {
  readonly reading = input.required<Reading<unknown>>();
  readonly loadingMessage = input.required<string>();
  readonly failedTitle = input.required<string>();
}
