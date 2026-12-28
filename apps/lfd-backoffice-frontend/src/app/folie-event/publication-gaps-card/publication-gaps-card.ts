import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
} from 'fold-ng';

import { SalesService } from '../data/sales.service';

type LoadState = 'loading' | 'error' | 'ready';

/**
 * **Ce qui manque pour publier**, dans les mots de l'API : la règle est celle de
 * la publication, l'écran n'en devine rien. La page ne la montre qu'en brouillon.
 */
@Component({
  selector: 'app-fe-publication-gaps-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
  ],
  templateUrl: './publication-gaps-card.html',
  styleUrl: './publication-gaps-card.scss',
})
export class PublicationGapsCard {
  private readonly api = inject(SalesService);

  readonly eventId = input.required<string>();
  /** Change après chaque enregistrement de la page. */
  readonly revision = input(0);

  protected readonly state = signal<LoadState>('loading');
  protected readonly loadError = signal('');
  protected readonly missing = signal<readonly string[]>([]);
  /** Une réponse en retard sur la dernière demande est jetée. */
  private asked = 0;

  constructor() {
    effect(() => {
      this.eventId();
      this.revision();
      untracked(() => void this.load());
    });
  }

  async load(): Promise<void> {
    const turn = ++this.asked;
    if (this.state() === 'error') {
      this.state.set('loading');
    }
    try {
      const { missing } = await this.api.publicationGaps(this.eventId());
      if (turn === this.asked) {
        this.missing.set(missing);
        this.state.set('ready');
      }
    } catch (error) {
      if (turn === this.asked) {
        this.loadError.set(httpErrorMessage(error, 'Le serveur n’a pas répondu.'));
        this.state.set('error');
      }
    }
  }
}
