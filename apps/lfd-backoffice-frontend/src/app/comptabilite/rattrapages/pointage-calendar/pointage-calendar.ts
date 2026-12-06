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
import type { PointageDayStatusView, UnconfirmedDeliveryView } from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import { FoldButtonIconComponent } from 'fold-ng';

import { parisToday } from '../../../shared/paris-today';
import { AccountingAdjustmentsService } from '../../accounting-adjustments.service';
import { matchesClient } from '../client-search';

/** Longueur de `AAAA-MM`. */
const MONTH_LENGTH = 7;
const DAYS_PER_WEEK = 7;

/** Une moitié de case : fait (vert), à faire (rouge), ou rien (neutre). */
export type CalendarTone = 'done' | 'todo' | 'none';

/** Les deux moitiés d'une case : en haut les gestes, en bas le pointage. */
export interface DayTones {
  /** Les retraits et livraisons du jour sont-ils enregistrés ? */
  readonly handover: CalendarTone;
  /** Ses bons sont-ils pointés ? */
  readonly pointage: CalendarTone;
}

/** Une case de la grille ; `null` : une case vide avant le 1er ou après le dernier. */
export interface CalendarCell {
  readonly date: string;
  readonly dayOfMonth: number;
}

/** « décembre 2026 ». */
const MONTH_TITLE = new Intl.DateTimeFormat('fr-FR', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
/** « mardi 2 décembre 2026 ». */
const DAY_TITLE = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

function utc(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}

/** Le titre d'un jour `AAAA-MM-JJ`, la majuscule en tête. */
export function dayTitle(day: string): string {
  const text = DAY_TITLE.format(utc(day));
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Le mois `AAAA-MM` décalé de `step` mois. */
export function shiftMonth(month: string, step: number): string {
  const [year, monthOfYear] = month.split('-').map(Number);
  return new Date(Date.UTC(year ?? 0, (monthOfYear ?? 1) - 1 + step, 1))
    .toISOString()
    .slice(0, MONTH_LENGTH);
}

/**
 * Les semaines du mois `AAAA-MM`, lundi en tête : des cases vides avant le 1er
 * et après le dernier, pour que chaque jour tombe sous son jour de semaine.
 */
export function monthWeeks(month: string): readonly (readonly (CalendarCell | null)[])[] {
  const first = utc(`${month}-01`);
  const lead = (first.getUTCDay() + DAYS_PER_WEEK - 1) % DAYS_PER_WEEK;
  const length = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
  ).getUTCDate();
  const cells: (CalendarCell | null)[] = Array.from({ length: lead }, () => null);
  for (let dayOfMonth = 1; dayOfMonth <= length; dayOfMonth += 1) {
    cells.push({ date: `${month}-${String(dayOfMonth).padStart(2, '0')}`, dayOfMonth });
  }
  while (cells.length % DAYS_PER_WEEK !== 0) {
    cells.push(null);
  }
  const weeks: (CalendarCell | null)[][] = [];
  for (let index = 0; index < cells.length; index += DAYS_PER_WEEK) {
    weeks.push(cells.slice(index, index + DAYS_PER_WEEK));
  }
  return weeks;
}

/**
 * Les deux couleurs d'un jour pour la recherche en cours — seuls comptent les
 * clients dont l'enseigne ou la raison sociale y répond ; sans recherche,
 * tous.
 *
 * - **pointage** (en bas) : vert, tous leurs bons reçus ce jour et pas encore
 *   facturés sont pointés ; rouge, il en reste ; neutre, aucun bon.
 * - **gestes** (en haut) : rouge, une de leurs commandes servies ce jour
 *   attend qu'on enregistre son retrait ou sa livraison (« À constater ») ;
 *   vert, le jour a des bons reçus et aucun geste ne manque ; neutre sinon.
 */
export function tonesOf(
  status: PointageDayStatusView | undefined,
  unrecorded: readonly UnconfirmedDeliveryView[],
  search: string,
): DayTones {
  const payers = (status?.payers ?? []).filter((payer) =>
    matchesClient(search, [payer.payerTradeName, payer.payerName]),
  );
  const missing = unrecorded.some((order) =>
    matchesClient(search, [
      order.companyTradeName,
      order.companyName,
      order.parentCompanyName ?? null,
    ]),
  );
  const pointage: CalendarTone =
    payers.length === 0
      ? 'none'
      : payers.every((payer) => payer.pointedCount === payer.orderCount)
        ? 'done'
        : 'todo';
  const handover: CalendarTone = missing ? 'todo' : payers.length > 0 ? 'done' : 'none';
  return { handover, pointage };
}

const HANDOVER_WORDS: Readonly<Record<CalendarTone, string | null>> = {
  done: 'retraits et livraisons enregistrés',
  todo: 'un retrait ou une livraison reste à enregistrer',
  none: null,
};
const POINTAGE_WORDS: Readonly<Record<CalendarTone, string | null>> = {
  done: 'entièrement pointé',
  todo: 'reste à pointer',
  none: 'rien à pointer',
};

/**
 * **Le mini calendrier du pointage par date** (`le-pointage-et-les-rattrapages.md`,
 * « Par date ») : le mois, une case par jour coupée en diagonale — en haut
 * les retraits et livraisons enregistrés, en bas les bons pointés (cf.
 * {@link tonesOf}) —, que la recherche de client recolore sur ses seuls
 * clients. Un clic ouvre le jour ; les flèches changent de mois.
 *
 * Deux lectures par mois (`GET …/days`, `GET …/unconfirmed-deliveries`),
 * relues quand le mois montré, l'entité ou `version` changent ; la recherche
 * ne relit rien.
 */
@Component({
  selector: 'app-pointage-calendar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonIconComponent],
  templateUrl: './pointage-calendar.html',
  styleUrl: './pointage-calendar.scss',
})
export class PointageCalendar {
  private readonly api = inject(AccountingAdjustmentsService);

  readonly entityId = input.required<string>();
  /** Le jour ouvert, `AAAA-MM-JJ`. */
  readonly day = input.required<string>();
  /** Le client cherché : les couleurs ne disent que ses bons. */
  readonly search = input('');
  /** Monte après chaque relecture du jour : le mois se relit avec lui. */
  readonly version = input(0);
  readonly dayChange = output<string>();

  protected readonly today = parisToday();
  protected readonly weekdays = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
  /** Le mois montré : celui du jour ouvert, que les flèches déplacent. */
  protected readonly month = linkedSignal(() => this.day().slice(0, MONTH_LENGTH));
  protected readonly monthTitle = computed(() => MONTH_TITLE.format(utc(`${this.month()}-01`)));
  protected readonly weeks = computed(() => monthWeeks(this.month()));

  private readonly statuses = signal<ReadonlyMap<string, PointageDayStatusView>>(new Map());
  /** Les commandes servies sans geste enregistré, par jour de service. */
  private readonly unrecorded = signal<ReadonlyMap<string, readonly UnconfirmedDeliveryView[]>>(
    new Map(),
  );
  protected readonly loadError = signal<string | null>(null);

  constructor() {
    effect(() => {
      const entityId = this.entityId();
      const month = this.month();
      this.version();
      untracked(() => void this.load(entityId, month));
    });
  }

  protected tones(date: string): DayTones {
    return tonesOf(this.statuses().get(date), this.unrecorded().get(date) ?? [], this.search());
  }

  protected label(cell: CalendarCell): string {
    const tones = this.tones(cell.date);
    return [dayTitle(cell.date), HANDOVER_WORDS[tones.handover], POINTAGE_WORDS[tones.pointage]]
      .filter((part): part is string => part !== null)
      .join(', ');
  }

  protected open(day: string): void {
    if (day !== this.day()) {
      this.dayChange.emit(day);
    }
  }

  protected step(months: number): void {
    this.month.set(shiftMonth(this.month(), months));
  }

  private async load(entityId: string, month: string): Promise<void> {
    this.loadError.set(null);
    try {
      // Deux lectures pour le mois, jamais une par jour : le pointage du mois,
      // et les commandes servies sans geste enregistré.
      const [view, unconfirmed] = await Promise.all([
        this.api.pointageMonth(entityId, month),
        this.api.unconfirmedDeliveries(),
      ]);
      this.statuses.set(new Map(view.days.map((entry) => [entry.day, entry])));
      const byDay = new Map<string, UnconfirmedDeliveryView[]>();
      for (const order of unconfirmed.orders) {
        byDay.set(order.serviceDay, [...(byDay.get(order.serviceDay) ?? []), order]);
      }
      this.unrecorded.set(byDay);
    } catch (caught) {
      this.statuses.set(new Map());
      this.unrecorded.set(new Map());
      this.loadError.set(httpErrorMessage(caught, 'Le calendrier du pointage est illisible.'));
    }
  }
}
