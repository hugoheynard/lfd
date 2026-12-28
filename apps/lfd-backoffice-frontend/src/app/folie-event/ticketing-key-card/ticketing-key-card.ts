import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import type {
  FolieEventTicketingKeyRingView,
  FolieEventTicketingKeyView,
} from '@lfd/backoffice-contracts';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldInlineConfirmComponent,
  FoldPanelHostService,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { Gesture } from '../data/gesture';
import { startLabel } from '../data/labels';
import {
  creationLabel,
  keyNumber,
  keyStateWords,
  PURPOSE_WORDS,
} from '../data/ticketing-key-labels';
import { TicketingKeysService } from '../data/ticketing-keys.service';
import {
  WithdrawKeyPanel,
  type WithdrawKeyPanelData,
} from '../withdraw-key-panel/withdraw-key-panel';

/** Un geste envoyé, qu'on peut renvoyer tel quel. */
interface Attempt {
  readonly send: () => Promise<void>;
  readonly done: string;
  readonly fallback: string;
}

/**
 * **Les clés d'un usage** : leur état, et les deux gestes. Un refus reste sous
 * les yeux ; quand on ne sait pas si le serveur a tout fait, « Recommencer »
 * renvoie le même geste sous la même clé d'intention.
 */
@Component({
  selector: 'app-fe-ticketing-key-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldInlineConfirmComponent,
  ],
  templateUrl: './ticketing-key-card.html',
  styleUrl: './ticketing-key-card.scss',
})
export class TicketingKeyCard {
  private readonly api = inject(TicketingKeysService);
  private readonly notify = inject(NotifyService);
  private readonly panels = inject(FoldPanelHostService);
  protected readonly gesture = new Gesture();

  readonly ring = input.required<FolieEventTicketingKeyRingView>();
  readonly canWrite = input(false);
  /** Un geste est parti, abouti ou non : les clés sont à relire. */
  readonly changed = output();

  protected readonly words = computed(() => PURPOSE_WORDS[this.ring().purpose]);
  protected readonly rows = computed(() => {
    const { purpose, keys } = this.ring();
    return keys.map((key) => ({
      key,
      number: keyNumber(key.id),
      state: keyStateWords(key, purpose),
      created: creationLabel(key),
    }));
  });
  /** Pourquoi la clé ne se change pas maintenant. */
  protected readonly blocked = computed(() => {
    const waiting = this.ring().keys.find(({ state }) => state === 'waiting');
    return waiting === undefined
      ? null
      : `Une clé neuve attend déjà : elle servira le ${startLabel(waiting.signsFrom)}. Vous pourrez en changer ensuite.`;
  });
  protected readonly blockedId = computed(() => `key-blocked-${this.ring().purpose}`);
  /** Le geste dont on ne sait pas s'il est appliqué. */
  protected readonly unsure = signal<Attempt | null>(null);

  async rotate(): Promise<void> {
    const { purpose } = this.ring();
    await this.attempt({
      send: () => this.api.rotate(purpose),
      done: this.words().rotated,
      fallback: 'La clé n’a pas pu être changée.',
    });
  }

  async withdraw({ id }: FolieEventTicketingKeyView): Promise<void> {
    const { purpose } = this.ring();
    const { closed } = this.panels.open<WithdrawKeyPanelData, true>(WithdrawKeyPanel, {
      data: { purpose, number: keyNumber(id) },
    });
    if ((await closed) === true) {
      await this.attempt({
        send: () => this.api.withdraw(id),
        done:
          purpose === 'ticket_qr'
            ? 'Clé retirée. Renvoyez maintenant les billets qu’elle avait signés.'
            : 'Clé retirée. Renvoyez maintenant les liens qu’elle avait signés.',
        fallback: 'La clé n’a pas pu être retirée.',
      });
    }
  }

  protected async attempt(attempt: Attempt): Promise<void> {
    if (this.gesture.busy()) {
      return;
    }
    let unsure = false;
    const done = await this.gesture.run(attempt.fallback, async () => {
      try {
        await attempt.send();
      } catch (error) {
        unsure = mayHaveBeenDone(error);
        throw error;
      }
    });
    this.unsure.set(unsure ? attempt : null);
    if (done) {
      this.notify.success(attempt.done);
    }
    this.changed.emit();
  }
}

const SERVER_FAILURE = 500;

/** Une panne, ou pas de réponse : le geste est peut-être enregistré. Un refus net, non. */
function mayHaveBeenDone(error: unknown): boolean {
  return (
    error instanceof HttpErrorResponse && (error.status === 0 || error.status >= SERVER_FAILURE)
  );
}
