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
import { addDays, type PointageDayStatus } from '@lfd/contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldButtonIconComponent,
  FoldCalendarDayDirective,
  FoldCalendarMonthComponent,
} from 'fold-ng';

import { parisToday } from '../../../shared/paris-today';
import { AccountingAdjustmentsService } from '../../accounting-adjustments.service';

/** Longueur de `AAAA-MM`. */
const MONTH_LENGTH = 7;

/** « mardi 2 décembre 2026 » : un jour civil, sans fuseau. */
const DAY_TITLE = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

/** Le titre d'un jour `AAAA-MM-JJ`, la majuscule en tête. */
export function dayTitle(day: string): string {
  const text = DAY_TITLE.format(new Date(`${day}T00:00:00.000Z`));
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Ce que le calendrier dit d'un jour : la couleur suit le statut, neutre sans bon. */
export type CalendarTone = 'pointed' | 'to-point' | 'none';

const TONES: Readonly<Record<PointageDayStatus, CalendarTone>> = {
  pointed: 'pointed',
  to_point: 'to-point',
};

/**
 * **Le jour et son calendrier** (vue par jour du pointage,
 * `le-pointage-et-les-rattrapages.md`) : le jour ouvert, ses flèches vers la
 * veille et le lendemain, « Aujourd'hui », et un petit calendrier du mois —
 * vert, un jour dont tous les bons sont pointés ; rouge, un jour où il en
 * reste ; neutre, un jour sans bon à pointer. Un clic sur un jour l'ouvre.
 *
 * Le mois se lit en une lecture (`GET …/days`), relue quand le mois montré,
 * l'entité ou `version` changent — la page la fait monter après un geste.
 */
@Component({
  selector: 'app-pointage-calendar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldButtonIconComponent,
    FoldCalendarDayDirective,
    FoldCalendarMonthComponent,
  ],
  templateUrl: './pointage-calendar.html',
  styleUrl: './pointage-calendar.scss',
})
export class PointageCalendar {
  private readonly api = inject(AccountingAdjustmentsService);

  readonly entityId = input.required<string>();
  /** Le jour ouvert, `AAAA-MM-JJ`. */
  readonly day = input.required<string>();
  /** Monte après chaque relecture du jour : le mois se relit avec lui. */
  readonly version = input(0);
  readonly dayChange = output<string>();

  protected readonly today = parisToday();
  protected readonly title = computed(() => dayTitle(this.day()));
  /** Le mois montré : celui du jour ouvert, que les flèches du calendrier déplacent. */
  protected readonly month = linkedSignal(() => this.day());

  private readonly statuses = signal<ReadonlyMap<string, CalendarTone>>(new Map());
  protected readonly loadError = signal<string | null>(null);

  constructor() {
    effect(() => {
      const entityId = this.entityId();
      const month = this.month().slice(0, MONTH_LENGTH);
      this.version();
      untracked(() => void this.load(entityId, month));
    });
  }

  protected toneOf(date: string): CalendarTone {
    return this.statuses().get(date) ?? 'none';
  }

  protected open(day: string): void {
    if (day !== this.day()) {
      this.dayChange.emit(day);
    }
  }

  protected step(days: number): void {
    this.dayChange.emit(addDays(this.day(), days));
  }

  private async load(entityId: string, month: string): Promise<void> {
    this.loadError.set(null);
    try {
      const view = await this.api.pointageMonth(entityId, month);
      this.statuses.set(new Map(view.days.map((entry) => [entry.day, TONES[entry.status]])));
    } catch (caught) {
      this.statuses.set(new Map());
      this.loadError.set(httpErrorMessage(caught, 'Le calendrier du pointage est illisible.'));
    }
  }
}
