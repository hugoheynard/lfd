import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import type { FolieEventEventView, FolieEventSentMessageView } from '@lfd/backoffice-contracts';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCardComponent,
  FoldDisclosureComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldPanelHostService,
} from 'fold-ng';

import { startLabel } from '../data/labels';
import { TicketingService } from '../data/ticketing.service';
import {
  WriteMessagePanel,
  type WriteMessagePanelData,
} from '../write-message-panel/write-message-panel';

type LoadState = 'loading' | 'error' | 'ready';

/**
 * **Les messages aux inscrits** : ce qui est parti, qui l'a écrit, et où en est
 * l'envoi. Avec le droit d'écrire, en envoyer un.
 */
@Component({
  selector: 'app-fe-event-messages-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCardComponent,
    FoldDisclosureComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
  ],
  templateUrl: './event-messages-card.html',
  styleUrl: './event-messages-card.scss',
})
export class EventMessagesCard {
  private readonly api = inject(TicketingService);
  private readonly panels = inject(FoldPanelHostService);

  readonly event = input.required<FolieEventEventView>();
  readonly canWrite = input(false);

  protected readonly state = signal<LoadState>('loading');
  private readonly messages = signal<readonly FolieEventSentMessageView[]>([]);
  protected readonly rows = computed(() => this.messages().map(rowOf));
  /** On n'écrit qu'aux inscrits d'une soirée en ligne. */
  protected readonly canSend = computed(() => {
    const { status } = this.event();
    return this.canWrite() && (status === 'published' || status === 'paused');
  });

  constructor() {
    const id = computed(() => this.event().id);
    effect(() => {
      const eventId = id();
      untracked(() => void this.load(eventId));
    });
  }

  async load(id = this.event().id): Promise<void> {
    if (this.messages().length === 0) {
      this.state.set('loading');
    }
    try {
      const messages = await this.api.messages(id);
      if (id === this.event().id) {
        this.messages.set(messages);
        this.state.set('ready');
      }
    } catch {
      if (id === this.event().id) {
        this.state.set('error');
      }
    }
  }

  async write(): Promise<void> {
    const { closed } = this.panels.open<WriteMessagePanelData, true>(WriteMessagePanel, {
      data: { event: this.event() },
    });
    if ((await closed) === true) {
      await this.load();
    }
  }
}

function rowOf(message: FolieEventSentMessageView) {
  const { id, fr, en, sentAt, sentBy, requested, finishedAt } = message;
  const mails = `${requested.toLocaleString('fr-FR')} e-mail${requested > 1 ? 's' : ''}`;
  return {
    id,
    fr,
    en,
    done: finishedAt !== null,
    who: `${startLabel(sentAt)} · ${sentBy ?? 'une personne qui n’est plus dans l’équipe'}`,
    progress: finishedAt === null ? `${mails} pour l’instant` : mails,
  };
}
