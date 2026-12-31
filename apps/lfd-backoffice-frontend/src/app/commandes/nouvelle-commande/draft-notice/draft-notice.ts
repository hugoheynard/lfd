import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { FoldButtonComponent, FoldCalloutComponent } from 'fold-ng';

import { narrowViewport } from '../../../shared/viewport/narrow-viewport';
import type { DraftKeeperState } from '../draft-keeper';

/**
 * **Ce qu'il en est du brouillon du client** : repris, en attente parce que le panier
 * n'était pas vide, ou illisible. Rien quand il n'y en a pas.
 */
@Component({
  selector: 'app-draft-notice',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldCalloutComponent],
  templateUrl: './draft-notice.html',
  styleUrl: './draft-notice.scss',
})
export class DraftNotice {
  readonly state = input.required<DraftKeeperState<unknown>>();

  protected readonly label = computed(() => {
    const state = this.state();
    return state.kind === 'resumed' || state.kind === 'waiting' ? state.label : '';
  });
  /** Au téléphone, la date et une icône : la phrase y mangeait une ligne (Hugo, 2026-11-28). */
  protected readonly phone = narrowViewport();

  /** Remplacer la saisie par le brouillon en attente. */
  readonly resume = output();
  /** Jeter le brouillon repris, et repartir d'un panier vide. */
  readonly drop = output();
  /** Relire le brouillon. */
  readonly retry = output();
}
