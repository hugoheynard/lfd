import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { MediaWidthPipe } from '@lfd/front-ops/media-width';
import {
  FoldBadgeComponent,
  FoldButtonIconComponent,
  FoldCalloutComponent,
  FoldIconComponent,
  FoldMeterComponent,
} from 'fold-ng';

import type { CardSession } from '../data/card-session';
import { DoorScan } from '../data/door-scan';
import { STATUS_LABELS, STATUS_VARIANTS } from '../data/labels';
import { isFull, isOver, isToPublish, saleLabel } from '../data/session-sale';
import { hoursOfSession, shortDate } from '../data/week';

/**
 * **Une soirée au calendrier** : son affiche pour la reconnaître, son heure, son remplissage,
 * jusqu'à quand on y prend un billet. Finie, elle se voile. À droite, scanner et le bilan.
 */
@Component({
  selector: 'app-fe-week-session-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonIconComponent,
    FoldCalloutComponent,
    FoldIconComponent,
    FoldMeterComponent,
    RouterLink,
    MediaWidthPipe,
  ],
  providers: [DoorScan],
  templateUrl: './week-session-card.html',
  styleUrl: './week-session-card.scss',
})
export class WeekSessionCard {
  protected readonly scan = inject(DoorScan);

  readonly session = input.required<CardSession>();
  /** Le jour du serveur, `AAAA-MM-JJ`. */
  readonly today = input.required<string>();
  /** En millisecondes. */
  readonly now = input.required<number>();
  /** Une vignette à côté du texte, au lieu de l'affiche au-dessus. */
  readonly compact = input(false, { transform: booleanAttribute });

  /** Dit aussi le jour, hors d'un calendrier qui le dit déjà. */
  readonly dated = input(false, { transform: booleanAttribute });

  protected readonly hours = computed(() => {
    const hours = hoursOfSession(this.session());
    return this.dated() ? `${shortDate(this.session().day)}, ${hours}` : hours;
  });
  /** En ligne, c'est le cas ordinaire : on ne le dit pas sur chaque carte. */
  protected readonly badge = computed(() => {
    const { status } = this.session();
    return status === 'published'
      ? null
      : { label: STATUS_LABELS[status], variant: STATUS_VARIANTS[status] };
  });
  /** Un brouillon et une soirée annulée ne se remplissent pas. */
  protected readonly fills = computed(() => {
    const { status } = this.session();
    return status === 'published' || status === 'paused';
  });
  /** Le compte est le nom de la barre : la carte dit déjà de quelle soirée. */
  protected readonly filling = computed(() => {
    const { taken, capacity } = this.session();
    return `${taken} / ${capacity} places`;
  });
  /** Ses espaces, plus précis que le lieu ; sinon le lieu. */
  protected readonly where = computed(() => {
    const { spaces, venueName } = this.session();
    return spaces.length > 0 ? spaces.join(', ') : venueName;
  });
  /** Tant qu'on vend et que ce n'est pas fini : après, plus rien à attribuer. */
  protected readonly spaceWarning = computed(() => {
    const { spaceFit } = this.session();
    if (!this.fills() || this.past()) {
      return null;
    }
    return spaceFit === 'short'
      ? 'Salle trop petite'
      : spaceFit === 'unassigned'
        ? 'Espaces à attribuer'
        : null;
  });
  protected readonly full = computed(() => isFull(this.session()));
  protected readonly past = computed(() => isOver(this.session(), this.now()));
  /** Passé, un brouillon n'a plus rien à publier. */
  protected readonly toPublish = computed(() => isToPublish(this.session(), this.now()));
  protected readonly sale = computed(() => saleLabel(this.session(), this.now()));
  protected readonly scannable = computed(() =>
    this.scan.possible(this.session(), this.today(), this.now()),
  );
}
