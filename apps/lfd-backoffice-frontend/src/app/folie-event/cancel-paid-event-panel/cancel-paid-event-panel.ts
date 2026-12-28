import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import type {
  FolieEventCancellationPreviewView,
  FolieEventEventView,
} from '@lfd/backoffice-contracts';
import { formatCents } from '@lfd/b2b-ui/order';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  FoldTextareaComponent,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { Gesture } from '../data/gesture';
import { RefundsService } from '../data/refunds.service';
import { TicketedEventsService } from '../data/ticketed-events.service';

export interface CancelPaidEventPanelData {
  readonly event: FolieEventEventView;
  readonly preview: FolieEventCancellationPreviewView;
}

/** Ce que l'écran montre après un refus : relu et à revalider, ou pas relu. */
type Reread = 'none' | 'done' | 'failed';

/**
 * **Annuler une soirée payante** et rembourser ses acheteurs. Ferme sur `true`.
 *
 * La validation porte la version et le compte affichés. Après un refus,
 * l'événement et l'aperçu sont relus ensemble : relire l'aperçu seul laisserait
 * une version périmée, que le serveur refuserait à chaque essai. Rien ne repart
 * sans un nouveau clic, sur le nouveau montant.
 */
@Component({
  selector: 'app-fe-cancel-paid-event-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
    FoldTextareaComponent,
  ],
  templateUrl: './cancel-paid-event-panel.html',
  styleUrl: './cancel-paid-event-panel.scss',
})
export class CancelPaidEventPanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'sm' };

  private readonly refunds = inject(RefundsService);
  private readonly events = inject(TicketedEventsService);
  private readonly notify = inject(NotifyService);
  private readonly ref = inject<FoldPanelRef<true>>(FoldPanelRef);
  protected readonly gesture = new Gesture();

  readonly data = input.required<CancelPaidEventPanelData>();
  readonly event = linkedSignal(() => this.data().event);
  readonly preview = linkedSignal(() => this.data().preview);
  readonly reason = signal('');
  protected readonly rereading = signal(false);
  protected readonly reread = signal<Reread>('none');

  /** Une autre personne a pu l'annuler ou le repasser en brouillon entre-temps. */
  protected readonly cancellable = computed(() => {
    const { status } = this.event();
    return status === 'published' || status === 'paused';
  });
  readonly canSubmit = computed(
    () =>
      this.reason().trim() !== '' &&
      this.cancellable() &&
      this.reread() !== 'failed' &&
      !this.rereading() &&
      !this.gesture.busy(),
  );
  protected readonly amount = computed(() => formatCents(this.preview().amountCents));
  protected readonly action = computed(() =>
    this.preview().amountCents > 0
      ? `Annuler et rembourser ${this.amount()}`
      : 'Annuler l’événement',
  );

  protected close(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    if (!this.canSubmit()) {
      return;
    }
    const { id, version } = this.event();
    const { purchases, amountCents } = this.preview();
    const done = await this.gesture.run('L’événement n’a pas pu être annulé.', () =>
      this.refunds.cancelPaid(id, {
        version,
        reason: this.reason().trim(),
        purchases,
        amountCents,
      }),
    );
    if (done) {
      this.notify.success(
        purchases > 0
          ? 'Événement annulé. Les remboursements partent dans les cinq minutes.'
          : 'Événement annulé.',
      );
      this.ref.close(true);
      return;
    }
    await this.readAgain();
  }

  async readAgain(): Promise<void> {
    if (this.rereading()) {
      return;
    }
    const { id } = this.event();
    this.rereading.set(true);
    try {
      const [event, preview] = await Promise.all([
        this.events.one(id),
        this.refunds.cancellationPreview(id),
      ]);
      this.event.set(event);
      this.preview.set(preview);
      this.reread.set('done');
    } catch {
      this.reread.set('failed');
    } finally {
      this.rereading.set(false);
    }
  }
}
