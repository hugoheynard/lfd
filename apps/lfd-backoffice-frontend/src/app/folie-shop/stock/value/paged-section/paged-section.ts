import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldPaginatorComponent,
  type FoldPaginatorLabels,
} from 'fold-ng';

import { type PagedReading, VALUE_PAGE_SIZE } from '../data/paged-reading';

/** Le paginator parle anglais par défaut ; cet écran, non. */
export const PAGER_LABELS: Partial<FoldPaginatorLabels> = {
  nav: 'Pagination',
  previous: 'Page précédente',
  next: 'Page suivante',
  empty: 'Aucune ligne',
  page: (page) => `Page ${String(page)}`,
  range: (start, end, total) => `${String(start)}–${String(end)} sur ${String(total)}`,
};

/**
 * **Les états d'une lecture paginée** : le chargement, le refus avec les mots
 * du serveur, puis le contenu que la carte projette, et ses pages. Une page
 * refusée laisse la précédente à l'écran. Aucun appel à lui : la carte crée
 * la lecture.
 */
@Component({
  selector: 'app-paged-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldPaginatorComponent,
  ],
  templateUrl: './paged-section.html',
  styleUrl: './paged-section.scss',
})
export class PagedSection {
  readonly reading = input.required<PagedReading<{ readonly count: number }>>();
  readonly loadingMessage = input.required<string>();
  readonly failedTitle = input.required<string>();

  protected readonly pageSize = VALUE_PAGE_SIZE;
  protected readonly labels = PAGER_LABELS;
}
