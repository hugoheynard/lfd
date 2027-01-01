import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FoldButtonComponent, FoldCalloutComponent } from 'fold-ng';

import { Door } from '../data/door';
import { Words } from '../words/words';

/**
 * **Rendre ce téléphone** : tout envoyer, puis tout effacer. S'il reste des
 * passages que le serveur n'a pas, le geste dit combien, et demande.
 */
@Component({
  selector: 'app-give-back',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldCalloutComponent],
  host: { '[class.asking]': 'asking()' },
  template: `
    @if (asking()) {
      <fold-callout variant="warning" announce data-give-back-ask>{{ question() }}</fold-callout>
      <div class="door-pair">
        <button foldButton block emphasis="outline" intent="neutral" (click)="cancel()">
          {{ t().giveBack.keep }}
        </button>
        <button
          foldButton
          block
          intent="danger"
          [loading]="busy()"
          (click)="confirm()"
          data-give-back-confirm
        >
          {{ lost() === null ? t().giveBack.confirm : t().giveBack.confirmLost }}
        </button>
      </div>
    } @else {
      <button
        foldButton
        block
        emphasis="outline"
        intent="neutral"
        (click)="asking.set(true)"
        data-give-back
      >
        {{ t().giveBack.ask }}
      </button>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--fold-space-md);
    }
    /* La question prend toute la largeur, même rangée à côté d'un autre geste. */
    :host(.asking) {
      grid-column: 1 / -1;
    }
  `,
})
export class GiveBack {
  private readonly door = inject(Door);
  protected readonly t = inject(Words).t;

  protected readonly asking = signal(false);
  protected readonly busy = signal(false);
  /** Les passages qui seraient perdus ; `null` : on n'a pas encore essayé d'envoyer. */
  protected readonly lost = signal<number | null>(null);
  protected readonly question = computed(() => {
    const lost = this.lost();
    const { explain, lost: losing } = this.t().giveBack;
    return lost === null ? explain : losing(lost);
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
