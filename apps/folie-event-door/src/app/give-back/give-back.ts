import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FoldButtonComponent, FoldCalloutComponent } from 'fold-ng';

import { Door } from '../data/door';
import { missingLabel } from '../labels';

/**
 * **Rendre ce téléphone** : tout envoyer, puis tout effacer. S'il reste des
 * passages que le serveur n'a pas, le geste dit combien, et demande.
 */
@Component({
  selector: 'app-give-back',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldCalloutComponent],
  template: `
    @if (asking()) {
      <fold-callout variant="warning" announce data-give-back-ask>
        {{ question() }}
        <button
          foldButton
          actions
          intent="danger"
          [loading]="busy()"
          (click)="confirm()"
          data-give-back-confirm
        >
          {{ lost() === null ? 'Rendre' : 'Effacer quand même' }}
        </button>
        <button foldButton actions emphasis="outline" intent="neutral" (click)="cancel()">
          Garder
        </button>
      </fold-callout>
    } @else {
      <button
        foldButton
        block
        emphasis="outline"
        intent="neutral"
        icon="logout"
        (click)="asking.set(true)"
        data-give-back
      >
        Rendre ce téléphone
      </button>
    }
  `,
})
export class GiveBack {
  private readonly door = inject(Door);

  protected readonly asking = signal(false);
  protected readonly busy = signal(false);
  /** Les passages qui seraient perdus ; `null` : on n'a pas encore essayé d'envoyer. */
  protected readonly lost = signal<number | null>(null);
  protected readonly question = computed(() => {
    const lost = this.lost();
    return lost === null
      ? 'Les passages partent, puis la liste s’efface. Il faudra un nouveau code pour rouvrir la porte sur ce téléphone.'
      : `${missingLabel(lost)}. Effacer maintenant les perd pour de bon.`;
  });

  protected cancel(): void {
    this.asking.set(false);
    this.lost.set(null);
  }

  protected async confirm(): Promise<void> {
    this.busy.set(true);
    const left = this.lost() === null ? await this.door.sendAll() : 0;
    if (left === 0) {
      await this.door.giveBack();
    } else {
      this.lost.set(left);
    }
    this.busy.set(false);
  }
}
