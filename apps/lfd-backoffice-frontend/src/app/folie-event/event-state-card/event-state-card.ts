import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type {
  FolieEventCancellationPreviewView,
  FolieEventEventView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldDropdownComponent,
  FoldDropdownItemComponent,
  FoldPanelHostService,
  FoldPopoverTriggerDirective,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { Gesture } from '../data/gesture';
import { dayLabel } from '../data/labels';
import { RefundsService } from '../data/refunds.service';
import { type EventMove, TicketedEventsService } from '../data/ticketed-events.service';
import {
  CancelEventPanel,
  type CancelEventPanelData,
} from '../cancel-event-panel/cancel-event-panel';
import {
  CancelPaidEventPanel,
  type CancelPaidEventPanelData,
} from '../cancel-paid-event-panel/cancel-paid-event-panel';

interface Move {
  readonly move: EventMove;
  readonly label: string;
  readonly success: string;
  /** Le geste qu'on attend dans cet état : il a son bouton, les autres sont dans « Gérer ». */
  readonly leading?: true;
}

const PUBLISH: Move = {
  move: 'publish',
  label: 'Publier',
  success: 'Événement publié.',
  leading: true,
};
const WITHDRAW: Move = {
  move: 'withdraw',
  label: 'Repasser en brouillon',
  success: 'Repassé en brouillon.',
};

const ARCHIVE: Move = { move: 'archive', label: 'Archiver', success: 'Événement archivé.' };

const MOVES: Readonly<Record<FolieEventEventView['status'], readonly Move[]>> = {
  draft: [PUBLISH],
  published: [{ move: 'pause', label: 'Suspendre', success: 'Événement suspendu.' }, WITHDRAW],
  paused: [
    {
      move: 'resume',
      label: 'Remettre en ligne',
      success: 'De nouveau en ligne.',
      leading: true,
    },
    WITHDRAW,
  ],
  cancelled: [],
  archived: [
    { move: 'restore', label: 'Restaurer', success: 'Événement restauré.', leading: true },
  ],
};

const EXPLANATIONS: Readonly<Record<FolieEventEventView['status'], string>> = {
  draft: 'Seule l’équipe le voit. Tout se modifie encore.',
  published:
    'Prêt pour le public. Pour changer le lieu ou les séances, repassez-le en brouillon ; pour reporter une séance déjà vendue, suspendez-le.',
  paused: 'Mis de côté sans être annulé.',
  cancelled: 'C’est définitif. Copiez-le pour refaire la soirée.',
  archived: 'Rangé. Restaurez-le pour le reprendre.',
};

/**
 * **L'état de l'événement et ses passages**, sous le bandeau : le geste attendu a son
 * bouton, les autres sont dans « Gérer ». Seuls les gestes possibles
 * s'affichent ; un refus du serveur — la liste de ce qui manque pour publier —
 * reste sous les yeux pendant qu'on le règle.
 *
 * Annuler dépend de l'argent : une soirée payante demande le droit des
 * remboursements, parce que l'annulation simple annulerait les billets en
 * gardant l'argent.
 */
@Component({
  selector: 'app-fe-event-state-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldDropdownComponent,
    FoldDropdownItemComponent,
    FoldPopoverTriggerDirective,
    RouterLink,
  ],
  templateUrl: './event-state-card.html',
  styleUrl: './event-state-card.scss',
})
export class EventStateCard {
  private readonly api = inject(TicketedEventsService);
  private readonly refunds = inject(RefundsService);
  private readonly notify = inject(NotifyService);
  private readonly panels = inject(FoldPanelHostService);
  protected readonly gesture = new Gesture();

  readonly event = input.required<FolieEventEventView>();
  readonly canWrite = input(false);
  /** Rembourser : le droit d'écrire aux remboursements. */
  readonly canRefund = input(false);
  readonly changed = output();

  protected readonly explanation = computed(() => EXPLANATIONS[this.event().status]);
  protected readonly originDay = computed(() => dayLabel(this.event().origin?.day ?? ''));
  readonly moves = computed(() => {
    const { status, origin } = this.event();
    // Une date de rendez-vous se range et se reprend depuis son calendrier.
    const ownedByCalendar = status === 'archived' && origin !== null;
    return this.canWrite() && !ownedByCalendar ? MOVES[status] : [];
  });
  protected readonly leading = computed(() => this.moves().find((move) => move.leading) ?? null);
  /** Archiver vient avec : ce brouillon se restaure depuis l'onglet des archivés. */
  protected readonly others = computed(() => [
    ...this.moves().filter((move) => !move.leading),
    ...(this.archivable() ? [ARCHIVE] : []),
  ]);
  private readonly cancelOpen = computed(() => {
    const { status } = this.event();
    return status === 'published' || status === 'paused';
  });
  private readonly hasPaidTicketType = computed(() =>
    this.event().ticketTypes.some(({ priceCents }) => priceCents > 0),
  );
  readonly cancellable = computed(
    () => this.cancelOpen() && (this.canRefund() || (this.canWrite() && !this.hasPaidTicketType())),
  );
  /** L'annulation existe, mais il manque à la personne le droit de rendre l'argent. */
  readonly needsRefundRight = computed(
    () => this.cancelOpen() && this.canWrite() && !this.canRefund() && this.hasPaidTicketType(),
  );
  /** L'aperçu n'a trouvé aucun argent : l'annulation simple est au droit du programme. */
  protected readonly needsProgrammeRight = signal(false);
  readonly archivable = computed(
    () => this.canWrite() && this.event().status === 'draft' && this.event().origin === null,
  );

  /** Annulé ou rangé, il n'a plus d'affiche à prendre ni de vente à arrêter. */
  protected readonly alive = computed(() => {
    const { status } = this.event();
    return status !== 'cancelled' && status !== 'archived';
  });

  async feature(featured: boolean): Promise<void> {
    const { id, version } = this.event();
    const done = await this.gesture.run('La mise en avant n’a pas pu être enregistrée.', () =>
      this.api.setFeatured(id, { version, featured }),
    );
    if (done) {
      this.notify.success(featured ? 'Mis en avant.' : 'N’est plus mis en avant.');
    }
    this.changed.emit();
  }

  async declareSoldOut(soldOut: boolean): Promise<void> {
    const { id, version } = this.event();
    const done = await this.gesture.run('Le « Complet » n’a pas pu être enregistré.', () =>
      this.api.setSoldOut(id, { version, soldOut }),
    );
    if (done) {
      this.notify.success(soldOut ? 'Complet : la vente est arrêtée.' : 'La vente a repris.');
    }
    this.changed.emit();
  }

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

  /** Avec le droit de rembourser, l'aperçu dit d'abord s'il y a de l'argent en jeu. */
  async cancel(): Promise<void> {
    if (!this.cancellable() || this.gesture.busy()) {
      return;
    }
    this.needsProgrammeRight.set(false);
    if (!this.canRefund()) {
      return this.openUnpaid();
    }
    const event = this.event();
    let preview = null as FolieEventCancellationPreviewView | null;
    await this.gesture.run(
      'Ce qu’il y a à rembourser n’a pas pu être lu : rien n’est annulé. Réessayez.',
      async () => {
        preview = await this.refunds.cancellationPreview(event.id);
      },
    );
    if (preview === null) {
      return;
    }
    if (this.hasPaidTicketType() || involvesMoney(preview)) {
      return this.openPaid({ event, preview });
    }
    if (this.canWrite()) {
      return this.openUnpaid();
    }
    this.needsProgrammeRight.set(true);
  }

  private async openUnpaid(): Promise<void> {
    const { closed } = this.panels.open<CancelEventPanelData, true>(CancelEventPanel, {
      data: { event: this.event() },
    });
    this.reloadIf(await closed);
  }

  private async openPaid(data: CancelPaidEventPanelData): Promise<void> {
    const { closed } = this.panels.open<CancelPaidEventPanelData, true>(CancelPaidEventPanel, {
      data,
    });
    this.reloadIf(await closed);
  }

  private reloadIf(cancelled: true | undefined): void {
    if (cancelled === true) {
      this.changed.emit();
    }
  }
}

/** Des billets payés, même entrés, ou une commande payée sans place. */
function involvesMoney(preview: FolieEventCancellationPreviewView): boolean {
  return preview.purchases > 0 || preview.usedTickets > 0 || preview.unfulfilledPurchases > 0;
}
