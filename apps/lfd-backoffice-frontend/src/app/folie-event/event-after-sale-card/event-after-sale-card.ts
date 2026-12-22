import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import type { FolieEventEventView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldCheckboxComponent,
  FoldElementTitleComponent,
  FoldNumberInputComponent,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { Gesture } from '../data/gesture';
import { TicketedEventsService } from '../data/ticketed-events.service';

/** Trente jours : le serveur refuse au-delà. */
const MAX_REFUND_HOURS = 720;

/**
 * **Après la vente** : jusqu'à quand l'acheteur peut demander son
 * remboursement, et si l'événement relève de SIBIL. Deux sujets, deux
 * enregistrements — mais une seule version d'événement : pendant que l'un part,
 * et jusqu'à ce que l'événement soit relu, l'autre attend, sinon il partirait
 * avec une version périmée et serait refusé.
 */
@Component({
  selector: 'app-fe-event-after-sale-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldCheckboxComponent,
    FoldElementTitleComponent,
    FoldNumberInputComponent,
  ],
  templateUrl: './event-after-sale-card.html',
  styleUrl: './event-after-sale-card.scss',
})
export class EventAfterSaleCard {
  private readonly api = inject(TicketedEventsService);
  private readonly notify = inject(NotifyService);
  protected readonly refundGesture = new Gesture();
  protected readonly sibilGesture = new Gesture();

  readonly event = input.required<FolieEventEventView>();
  readonly editable = input(false);
  readonly changed = output();

  protected readonly maxHours = MAX_REFUND_HOURS;
  protected readonly open = computed(() => {
    const { status } = this.event();
    return this.editable() && status !== 'cancelled' && status !== 'archived';
  });

  /** Comparés par leur valeur : relire l'événement n'efface pas une saisie en cours. */
  private readonly savedHours = computed(() => this.event().buyerRefundHoursBefore);
  private readonly savedSibil = computed(() => this.event().reportsToSibil);
  readonly refundAllowed = linkedSignal(() => this.savedHours() !== null);
  readonly refundHours = linkedSignal(() => this.savedHours());
  readonly sibil = linkedSignal(() => this.savedSibil());

  /** La version du dernier enregistrement : périmée tant que l'événement n'est pas relu. */
  private readonly spentVersion = signal<number | null>(null);
  private readonly waiting = computed(
    () =>
      this.refundGesture.busy() ||
      this.sibilGesture.busy() ||
      this.spentVersion() === this.event().version,
  );
  readonly canSaveRefund = computed(() => {
    const hours = this.refundAllowed() ? this.refundHours() : null;
    return (
      this.open() &&
      !this.waiting() &&
      hours !== this.savedHours() &&
      (this.refundAllowed() ? isRefundDelay(hours) : true)
    );
  });
  readonly canSaveSibil = computed(
    () => this.open() && !this.waiting() && this.sibil() !== this.savedSibil(),
  );

  async saveRefund(): Promise<void> {
    if (!this.canSaveRefund()) {
      return;
    }
    const { id, version } = this.event();
    const buyerRefundHoursBefore = this.refundAllowed() ? this.refundHours() : null;
    const done = await this.refundGesture.run('Le délai n’a pas pu être enregistré.', () =>
      this.api.setBuyerRefund(id, { version, buyerRefundHoursBefore }),
    );
    if (done) {
      this.saved(version, 'Remboursement par l’acheteur enregistré.');
    }
  }

  async saveSibil(): Promise<void> {
    if (!this.canSaveSibil()) {
      return;
    }
    const { id, version } = this.event();
    const reportsToSibil = this.sibil();
    const done = await this.sibilGesture.run('Le réglage SIBIL n’a pas pu être enregistré.', () =>
      this.api.setSibil(id, { version, reportsToSibil }),
    );
    if (done) {
      this.saved(version, 'Réglage SIBIL enregistré.');
    }
  }

  private saved(version: number, message: string): void {
    this.spentVersion.set(version);
    this.notify.success(message);
    this.changed.emit();
  }
}

function isRefundDelay(hours: number | null): boolean {
  return hours !== null && Number.isInteger(hours) && hours >= 0 && hours <= MAX_REFUND_HOURS;
}
