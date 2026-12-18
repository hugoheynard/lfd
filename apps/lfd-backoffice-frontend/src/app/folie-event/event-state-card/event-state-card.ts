import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { FolieEventEventView } from '@lfd/backoffice-contracts';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  type FoldButtonIntent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDangerZoneComponent,
  FoldElementTitleComponent,
  FoldPanelHostService,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { Gesture } from '../data/gesture';
import { dayLabel, STATUS_LABELS, STATUS_VARIANTS } from '../data/labels';
import { type EventMove, TicketedEventsService } from '../data/ticketed-events.service';
import {
  CancelEventPanel,
  type CancelEventPanelData,
} from '../cancel-event-panel/cancel-event-panel';

interface Move {
  readonly move: EventMove;
  readonly label: string;
  readonly success: string;
  readonly intent: FoldButtonIntent;
}

const PUBLISH: Move = {
  move: 'publish',
  label: 'Publier',
  success: 'Événement publié.',
  intent: 'primary',
};
const WITHDRAW: Move = {
  move: 'withdraw',
  label: 'Repasser en brouillon',
  success: 'Repassé en brouillon.',
  intent: 'neutral',
};

const MOVES: Readonly<Record<FolieEventEventView['status'], readonly Move[]>> = {
  draft: [PUBLISH],
  published: [
    { move: 'pause', label: 'Suspendre', success: 'Événement suspendu.', intent: 'neutral' },
    WITHDRAW,
  ],
  paused: [
    {
      move: 'resume',
      label: 'Remettre en ligne',
      success: 'De nouveau en ligne.',
      intent: 'primary',
    },
    WITHDRAW,
  ],
  cancelled: [],
  archived: [
    { move: 'restore', label: 'Restaurer', success: 'Événement restauré.', intent: 'primary' },
  ],
};

const EXPLANATIONS: Readonly<Record<FolieEventEventView['status'], string>> = {
  draft: 'Seule l’équipe le voit. Tout se modifie encore.',
  published: 'Prêt pour le public. Pour changer le lieu ou les séances, repassez-le en brouillon.',
  paused: 'Mis de côté sans être annulé.',
  cancelled: 'C’est définitif. Copiez-le pour refaire la soirée.',
  archived: 'Rangé. Restaurez-le pour le reprendre.',
};

/**
 * **L'état de l'événement et ses passages.** Seuls les gestes possibles
 * s'affichent ; un refus du serveur — la liste de ce qui manque pour publier —
 * reste sous les yeux pendant qu'on le règle.
 */
@Component({
  selector: 'app-fe-event-state-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDangerZoneComponent,
    FoldElementTitleComponent,
    RouterLink,
  ],
  templateUrl: './event-state-card.html',
  styleUrl: './event-state-card.scss',
})
export class EventStateCard {
  private readonly api = inject(TicketedEventsService);
  private readonly notify = inject(NotifyService);
  private readonly panels = inject(FoldPanelHostService);
  protected readonly gesture = new Gesture();

  readonly event = input.required<FolieEventEventView>();
  readonly canWrite = input(false);
  readonly changed = output();

  protected readonly label = computed(() => STATUS_LABELS[this.event().status]);
  protected readonly variant = computed(() => STATUS_VARIANTS[this.event().status]);
  protected readonly explanation = computed(() => EXPLANATIONS[this.event().status]);
  protected readonly originDay = computed(() => dayLabel(this.event().origin?.day ?? ''));
  readonly moves = computed(() => {
    const { status, origin } = this.event();
    // Une date de rendez-vous se range et se reprend depuis son calendrier.
    const ownedByCalendar = status === 'archived' && origin !== null;
    return this.canWrite() && !ownedByCalendar ? MOVES[status] : [];
  });
  readonly cancellable = computed(() => {
    const { status } = this.event();
    return this.canWrite() && (status === 'published' || status === 'paused');
  });
  readonly archivable = computed(
    () => this.canWrite() && this.event().status === 'draft' && this.event().origin === null,
  );

  async play({ move, success }: Pick<Move, 'move' | 'success'>): Promise<void> {
    const { id, version } = this.event();
    const done = await this.gesture.run('Le changement n’a pas abouti : réessayez.', () =>
      this.api.move(id, move, version),
    );
    if (done) {
      this.notify.success(success);
    }
    this.changed.emit();
  }

  async cancel(): Promise<void> {
    const { closed } = this.panels.open<CancelEventPanelData, true>(CancelEventPanel, {
      data: { event: this.event() },
    });
    if ((await closed) === true) {
      this.changed.emit();
    }
  }
}
