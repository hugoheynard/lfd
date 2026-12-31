import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { FolieEventDashboardView } from '@lfd/backoffice-contracts';
import { formatCents } from '@lfd/b2b-ui/order';
import { MediaWidthPipe } from '@lfd/front-ops/media-width';
import { FoldMeterComponent, type FoldMeterTone } from 'fold-ng';

import { startLabel } from '../data/labels';
import { fillingRate, growthOf } from '../data/week';

/** Au-delà, la semaine est presque pleine : la jauge le dit. */
const NEARLY_FULL = 90;

/** **La semaine en quatre cartes**, sur la bande : remplissage, billets, encaissé, soirées. */
@Component({
  selector: 'app-fe-week-figures',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldMeterComponent, RouterLink, MediaWidthPipe],
  templateUrl: './week-figures.html',
  styleUrl: './week-figures.scss',
})
export class WeekFigures {
  readonly dashboard = input.required<FolieEventDashboardView>();

  protected readonly filling = computed(() => {
    const { taken, capacity } = this.dashboard().filling;
    const rate = fillingRate(taken, capacity);
    const tone: FoldMeterTone = rate !== null && rate >= NEARLY_FULL ? 'success' : 'accent';
    return { taken, capacity, rate, tone };
  });
  protected readonly tickets = computed(() => {
    const { sales } = this.dashboard();
    if (sales === null) {
      return null;
    }
    const { all, paid, free, offered } = sales.current.tickets;
    return {
      count: all,
      parts: [
        { count: paid, label: paid > 1 ? 'payés' : 'payé' },
        { count: free, label: free > 1 ? 'gratuits' : 'gratuit' },
        { count: offered, label: offered > 1 ? 'invitations' : 'invitation' },
      ],
      growth: growthOf(all, sales.previous.tickets.all, sales.sameHour),
    };
  });
  protected readonly collected = computed(() => {
    const { sales } = this.dashboard();
    if (sales === null) {
      return null;
    }
    const now = sales.current.collectedCents;
    return {
      amount: formatCents(now),
      growth: growthOf(now, sales.previous.collectedCents, sales.sameHour),
    };
  });

  /** Au téléphone, une seule phrase dit ce que chaque carte dit pour elle. */
  protected readonly caption = computed(() => {
    const { sales } = this.dashboard();
    return sales === null
      ? 'Cette semaine n’a pas commencé.'
      : `Face à la semaine d’avant${sales.sameHour ? ', à la même heure' : ''}. Encaissé avant remboursement.`;
  });

  /** Les soirées tenues, et la prochaine à partir d'aujourd'hui. */
  protected readonly parties = computed(() => {
    const { sessions, today } = this.dashboard();
    const held = sessions.filter(({ status }) => status !== 'cancelled');
    const next = held.find(({ day }) => day >= today);
    return {
      count: held.length,
      clashes: held.some(({ clashes }) => clashes),
      next:
        next === undefined
          ? null
          : {
              title: next.title,
              posterUrl: next.posterUrl,
              when: `${next.day === today ? 'Aujourd’hui' : 'Prochaine'} · ${startLabel(next.startsAt)}`,
              link: ['/folie-event/evenements', next.eventId],
            },
    };
  });
}
