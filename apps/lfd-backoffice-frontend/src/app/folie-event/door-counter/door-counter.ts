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
import type {
  FolieEventDoorCounterView,
  FolieEventDoorFlaggedPassageView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldLoadingStateComponent,
  FoldMeterComponent,
  type FoldMeterTone,
  FoldPaginatorComponent,
  type FoldPaginatorLabels,
} from 'fold-ng';

import { DoorService } from '../data/door.service';
import { flaggedReasons, PASSAGE_KIND_LABELS, passageTimeLabel } from '../data/door-labels';

type LoadState = 'loading' | 'error' | 'ready';

/** Une page de passages signalés à l'écran. */
export const FLAGGED_PAGE_SIZE = 20;

/** À partir de quelle part du maximum la jauge passe à l'orange. */
const NEARLY_FULL = 0.9;

const PAGINATOR_LABELS: FoldPaginatorLabels = {
  pageSize: 'Passages par page',
  perPage: 'par page',
  nav: 'Pagination des passages signalés',
  previous: 'Page précédente',
  next: 'Page suivante',
  empty: 'Aucun passage',
  page: (page) => `Page ${page}`,
  range: (start, end, total) => `${start}–${end} sur ${total}`,
};

/** Un passage signalé, prêt à lire. */
export interface FlaggedRow {
  readonly key: string;
  readonly door: string;
  readonly reasons: string;
  readonly kind: string;
  readonly deviceAt: string;
  readonly receivedAt: string;
  /** « code · nom » du billet, ou `null` s'il n'y en a pas. */
  readonly ticket: string | null;
}

/**
 * **Le compteur de la porte d'une séance** : billets entrés sur attendus,
 * présents sur le maximum du lieu, entrées sans billet, sorties ; le
 * dépassement et le compte négatif s'affichent comme des alertes nommées —
 * jamais refusés. Puis les passages signalés, paginés. Lu à la demande :
 * « Actualiser » le relit.
 */
@Component({
  selector: 'app-fe-door-counter',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldLoadingStateComponent,
    FoldMeterComponent,
    FoldPaginatorComponent,
  ],
  templateUrl: './door-counter.html',
  styleUrl: './door-counter.scss',
})
export class DoorCounter {
  private readonly api = inject(DoorService);

  readonly sessionId = input.required<string>();

  protected readonly pageSize = FLAGGED_PAGE_SIZE;
  protected readonly paginatorLabels = PAGINATOR_LABELS;
  protected readonly state = signal<LoadState>('loading');
  readonly page = signal(1);
  readonly counter = signal<FolieEventDoorCounterView | null>(null);

  protected readonly presentTone = computed((): FoldMeterTone => {
    const counter = this.counter();
    return counter === null ? 'accent' : toneOf(counter);
  });
  readonly flagged = computed((): readonly FlaggedRow[] =>
    (this.counter()?.flagged.items ?? []).map(flaggedRowOf),
  );
  protected readonly flaggedTotal = computed(() => this.counter()?.flagged.total ?? 0);

  /** La séance du dernier chargement : une autre séance repart de la page 1. */
  private shown: string | null = null;

  constructor() {
    effect(() => {
      const id = this.sessionId();
      const page = this.page();
      untracked(() => {
        if (id !== this.shown) {
          this.shown = id;
          this.counter.set(null);
          if (page !== 1) {
            this.page.set(1);
            return;
          }
        }
        void this.load(id, (page - 1) * FLAGGED_PAGE_SIZE);
      });
    });
  }

  async load(id = this.sessionId(), offset = (this.page() - 1) * FLAGGED_PAGE_SIZE): Promise<void> {
    if (this.counter() === null) {
      this.state.set('loading');
    }
    try {
      this.counter.set(await this.api.counter(id, { offset, limit: FLAGGED_PAGE_SIZE }));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }
}

export function toneOf({
  present,
  maxAttendance,
  overMaximum,
}: FolieEventDoorCounterView): FoldMeterTone {
  if (maxAttendance === null) {
    return 'accent';
  }
  if (overMaximum) {
    return 'alert';
  }
  return present >= maxAttendance * NEARLY_FULL ? 'warning' : 'accent';
}

export function flaggedRowOf(passage: FolieEventDoorFlaggedPassageView, index: number): FlaggedRow {
  return {
    key: `${passage.accessId}-${passage.receivedAt}-${index}`,
    door: passage.accessLabel,
    reasons: flaggedReasons(passage).join(' · '),
    kind: PASSAGE_KIND_LABELS[passage.kind],
    deviceAt: passageTimeLabel(passage.deviceAt),
    receivedAt: passageTimeLabel(passage.receivedAt),
    ticket:
      passage.ticket === null ? null : `${passage.ticket.code} · ${passage.ticket.holderName}`,
  };
}
