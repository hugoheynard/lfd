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
import type { FolieEventSalesCurveView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDisclosureComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldSelectComponent,
} from 'fold-ng';

import { Chart } from '../../shared/chart/chart';
import { SalesService } from '../data/sales.service';
import { curveDays, curveOption, daySentence, places } from './sales-curve';

type LoadState = 'loading' | 'error' | 'ready';

/**
 * **La courbe des ventes** : les places prises depuis le premier jour, tous
 * tarifs ou un seul. La liste sous le graphe dit les mêmes nombres, jour par
 * jour : le canevas ne se lit pas à voix haute.
 */
@Component({
  selector: 'app-fe-sales-curve-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Chart,
    FoldButtonComponent,
    FoldCardComponent,
    FoldDisclosureComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldSelectComponent,
  ],
  templateUrl: './sales-curve-card.html',
  styleUrl: './sales-curve-card.scss',
})
export class SalesCurveCard {
  private readonly api = inject(SalesService);

  readonly eventId = input.required<string>();

  protected readonly state = signal<LoadState>('loading');
  private readonly curve = signal<FolieEventSalesCurveView>({ ticketTypes: [] });
  /** Vide : tous les tarifs. */
  readonly ticketTypeId = signal('');

  protected readonly ticketTypes = computed(() => this.curve().ticketTypes);
  protected readonly days = computed(() => curveDays(this.curve(), this.ticketTypeId()));
  protected readonly total = computed(() => places(this.days().at(-1)?.total ?? 0));
  protected readonly option = computed(() => curveOption(this.days(), primaryColor()));
  /** Le plus récent d'abord, sans les jours où rien ne s'est pris. */
  protected readonly lines = computed(() =>
    this.days()
      .filter(({ count }) => count !== 0)
      .map((day) => ({ day: day.day, text: daySentence(day) }))
      .reverse(),
  );

  constructor() {
    effect(() => {
      const id = this.eventId();
      untracked(() => void this.load(id));
    });
  }

  async load(id = this.eventId()): Promise<void> {
    this.state.set('loading');
    this.ticketTypeId.set('');
    try {
      const curve = await this.api.salesCurve(id);
      if (id === this.eventId()) {
        this.curve.set(curve);
        this.state.set('ready');
      }
    } catch {
      if (id === this.eventId()) {
        this.state.set('error');
      }
    }
  }
}

function primaryColor(): string {
  const read = getComputedStyle(document.documentElement).getPropertyValue('--fold-color-primary');
  return read.trim() || '#64748b';
}
