import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { FoldButtonComponent, FoldCalloutComponent } from 'fold-ng';

import type { ParticularDraftState } from '../particular-draft-keeper';

/**
 * **Ce qu'il en est du brouillon de la personne** : repris, en attente parce que
 * le panier n'était pas vide, ou illisible. Rien quand il n'y en a pas.
 */
@Component({
  selector: 'app-particular-draft-notice',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldCalloutComponent],
  templateUrl: './particular-draft-notice.html',
})
export class ParticularDraftNotice {
  readonly state = input.required<ParticularDraftState>();

  protected readonly label = computed(() => {
    const state = this.state();
    return state.kind === 'resumed' || state.kind === 'waiting' ? state.label : '';
  });

  /** Remplacer la saisie par le brouillon en attente. */
  readonly resume = output<void>();
  /** Jeter le brouillon repris, et repartir d'un panier vide. */
  readonly drop = output<void>();
  /** Relire le brouillon. */
  readonly retry = output<void>();
}
