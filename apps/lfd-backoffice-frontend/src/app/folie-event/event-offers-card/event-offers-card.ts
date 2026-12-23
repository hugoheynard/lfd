import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
} from '@angular/core';
import type { FolieEventEventView, FolieEventOfferReportView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldMeterComponent,
  FoldNumberInputComponent,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { eurosOf } from '../data/amounts';
import { Gesture } from '../data/gesture';
import { OFFER_REASON_LABELS } from '../data/ticketing-labels';
import { TicketingService } from '../data/ticketing.service';

type LoadState = 'loading' | 'error' | 'ready';

/** Une ligne du bilan : qui ou pourquoi, combien, à quelle valeur. */
export interface OfferLine {
  readonly key: string;
  readonly label: string;
  readonly summary: string;
}

/**
 * **Les billets offerts** : le quota de l'événement (droit du programme) et le
 * bilan — combien sont offerts et encore valides, à quelle valeur, par motif et
 * par personne de l'équipe (droit des inscrits). Le quota s'enregistre avec la
 * version vue ; le bilan se relit à chaque `revision`.
 */
@Component({
  selector: 'app-fe-event-offers-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldMeterComponent,
    FoldNumberInputComponent,
  ],
  templateUrl: './event-offers-card.html',
  styleUrl: './event-offers-card.scss',
})
export class EventOffersCard {
  private readonly api = inject(TicketingService);
  private readonly notify = inject(NotifyService);
  protected readonly gesture = new Gesture();

  readonly event = input.required<FolieEventEventView>();
  readonly revision = input(0);
  /** Lire le bilan : le droit de lecture des inscrits. */
  readonly canReadReport = input(false);
  /** Poser le quota : le droit d'écrire au programme. */
  readonly canSetQuota = input(false);
  readonly changed = output();

  readonly quota = linkedSignal(() => this.event().offerQuota);
  readonly perStaff = linkedSignal(() => this.event().offerQuotaPerStaff);
  readonly canSave = computed(
    () =>
      this.canSetQuota() &&
      !this.gesture.busy() &&
      (this.quota() !== this.event().offerQuota ||
        this.perStaff() !== this.event().offerQuotaPerStaff) &&
      (this.quota() ?? 0) >= 0 &&
      (this.perStaff() ?? 0) >= 0,
  );

  protected readonly state = signal<LoadState>('loading');
  private readonly report = signal<FolieEventOfferReportView | null>(null);
  protected readonly offered = computed(() => this.report()?.offered ?? null);
  protected readonly offeredSummary = computed(() => {
    const report = this.report();
    if (report === null) {
      return '';
    }
    const { count, valueCents } = report.offered;
    const value = `${eurosOf(valueCents)} €`;
    const quota = report.offerQuota === null ? 'sans quota' : `sur ${report.offerQuota}`;
    return `${count} offerts ${quota} · valeur ${value} · ${report.cancelledCount} annulés`;
  });
  readonly byReason = computed((): readonly OfferLine[] =>
    (this.report()?.byReason ?? []).map(({ reason, count, valueCents }) => ({
      key: reason,
      label: OFFER_REASON_LABELS[reason],
      summary: `${count} · ${eurosOf(valueCents)} €`,
    })),
  );
  readonly byStaff = computed((): readonly OfferLine[] =>
    (this.report()?.byStaff ?? []).map(({ staffUserId, staffName, count, valueCents }) => ({
      key: staffUserId,
      label: staffName ?? 'Personne sans nom connu',
      summary: `${count} · ${eurosOf(valueCents)} €`,
    })),
  );

  constructor() {
    effect(() => {
      const id = this.event().id;
      const readable = this.canReadReport();
      this.revision();
      if (readable) {
        untracked(() => void this.load(id));
      }
    });
  }

  async load(id = this.event().id): Promise<void> {
    if (this.report() === null) {
      this.state.set('loading');
    }
    try {
      this.report.set(await this.api.offerReport(id));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  async save(): Promise<void> {
    if (!this.canSave()) {
      return;
    }
    const { id, version } = this.event();
    const offerQuota = this.quota();
    const offerQuotaPerStaff = this.perStaff();
    const done = await this.gesture.run('Le quota n’a pas pu être enregistré.', () =>
      this.api.setOfferQuota(id, { version, offerQuota, offerQuotaPerStaff }),
    );
    if (done) {
      this.notify.success('Quota d’offerts enregistré.');
      this.changed.emit();
    }
  }
}
