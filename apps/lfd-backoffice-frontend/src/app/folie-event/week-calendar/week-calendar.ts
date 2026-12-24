import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FoldBadgeComponent } from 'fold-ng';

import { smallSessions } from '../data/headliner';
import type { WeekDay } from '../data/week';
import { WeekMarks } from '../week-marks/week-marks';
import { WeekSessionCard } from '../week-session-card/week-session-card';

/** Un jour vide garde de quoi se lire, et laisse sa place aux autres. */
const EMPTY_COLUMN = 'minmax(5.5rem, 0.3fr)';
const BUSY_COLUMN = 'minmax(0, 1fr)';
/** Sans nouveau mouvement pendant ce temps, le geste est fini. */
const SETTLED_MS = 120;

/**
 * **La semaine, jour par jour** : sept colonnes, étroites les jours vides, ou une liste de
 * jours quand la place manque. Une petite séance tient sur une ligne, les soirées gardent
 * leur affiche. Au téléphone, les jours défilent de côté, et la page s'ouvre sur aujourd'hui.
 */
@Component({
  selector: 'app-fe-week-calendar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldBadgeComponent, WeekMarks, WeekSessionCard],
  templateUrl: './week-calendar.html',
  styleUrl: './week-calendar.scss',
})
export class WeekCalendar {
  readonly days = input.required<readonly WeekDay[]>();
  /** Le jour du serveur, `AAAA-MM-JJ`. */
  readonly today = input.required<string>();
  /** En millisecondes. */
  readonly now = input.required<number>();
  /** Change quand le calendrier paraît : caché, il n'a pas de largeur où défiler. */
  readonly revealed = input(true);

  protected readonly columns = computed(() => {
    const busy = this.days().map(({ sessions }) => sessions.length > 0);
    // Une semaine entièrement vide n'a personne à qui laisser la place.
    return busy
      .map((held) => (held || !busy.includes(true) ? BUSY_COLUMN : EMPTY_COLUMN))
      .join(' ');
  });
  private readonly list = viewChild.required<ElementRef<HTMLElement>>('list');
  private readonly week = computed(() => this.days()[0]?.day);

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.settling));
    // Une fois par semaine lue : relire la même ne déplace pas ce qu'on regarde.
    afterRenderEffect(() => {
      this.week();
      this.revealed();
      untracked(() => this.showToday());
    });
  }

  private showToday(): void {
    const list = this.list().nativeElement;
    list.scrollLeft = placeOf(
      list,
      this.days().findIndex((day) => day.today),
    );
    this.follow();
    this.fit();
  }

  /** Le jour en tête du défilement : son trait s'allonge. */
  protected readonly shown = signal(0);
  /** La sienne : une journée longue n'allonge pas les autres. */
  protected readonly dayHeight = signal<string | null>(null);

  protected follow(): void {
    const list = this.list().nativeElement;
    const gaps = [...list.children].map((_, index) =>
      Math.abs(placeOf(list, index) - list.scrollLeft),
    );
    this.shown.set(Math.max(0, gaps.indexOf(Math.min(...gaps))));
    // Changer la hauteur pendant le geste l'interromprait : le navigateur recale tout.
    clearTimeout(this.settling);
    this.settling = setTimeout(() => this.fit(), SETTLED_MS);
  }

  private settling: ReturnType<typeof setTimeout> | undefined;

  /** Ce que le jour contient, et non sa case, étirée jusqu'aux traits. */
  private fit(): void {
    const day = this.list().nativeElement.children.item(this.shown());
    const content =
      day === null ? 0 : [...day.children].reduce((sum, part) => sum + heightOf(part), 0);
    this.dayHeight.set(`${content}px`);
  }

  protected goTo(index: number): void {
    const list = this.list().nativeElement;
    list.scrollTo({ left: placeOf(list, index), behavior: 'smooth' });
  }

  protected countLabel({ sessions }: WeekDay): string {
    return `${sessions.length} ${sessions.length > 1 ? 'événements' : 'événement'}`;
  }

  protected readonly small = computed(() =>
    smallSessions(this.days().flatMap(({ sessions }) => sessions)),
  );
}

/** Où défiler pour mettre ce jour en tête ; le début s'il n'y est pas. */
function placeOf(list: HTMLElement, index: number): number {
  const day = list.children.item(index);
  return day instanceof HTMLElement ? day.offsetLeft : 0;
}

function heightOf(part: Element): number {
  return part instanceof HTMLElement ? part.offsetHeight : 0;
}
