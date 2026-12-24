import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { FolieEventWeekSessionView } from '@lfd/backoffice-contracts';
import { FoldBadgeComponent, FoldIconComponent, FoldMeterComponent } from 'fold-ng';

import { STATUS_LABELS, STATUS_VARIANTS } from '../data/labels';
import { hoursOfSession } from '../data/week';

/** **Une soirée au calendrier** : son affiche pour la reconnaître, son heure, son remplissage. */
@Component({
  selector: 'app-fe-week-session-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldBadgeComponent, FoldIconComponent, FoldMeterComponent, RouterLink],
  templateUrl: './week-session-card.html',
  styleUrl: './week-session-card.scss',
})
export class WeekSessionCard {
  readonly session = input.required<FolieEventWeekSessionView>();
  /** Une vignette à côté du texte, au lieu de l'affiche au-dessus. */
  readonly compact = input(false, { transform: booleanAttribute });

  protected readonly hours = computed(() => hoursOfSession(this.session()));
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
    return `${taken} / ${capacity} places${this.full() ? ', complet' : ''}`;
  });
  /** Ses espaces, plus précis que le lieu ; sinon le lieu. */
  protected readonly where = computed(() => {
    const { spaces, venueName } = this.session();
    return spaces.length > 0 ? spaces.join(', ') : venueName;
  });
  protected readonly full = computed(() => this.session().taken >= this.session().capacity);
}
