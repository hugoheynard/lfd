import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { RevenueReportView } from '@lfd/backoffice-contracts';
import { formatCents } from '@lfd/b2b-ui/order';
import { FoldButtonComponent, FoldCardComponent } from 'fold-ng';

import { BASKET_VIEW, deltaOf, type Delta } from '../revenue-format';

interface Figure {
  readonly label: string;
  readonly value: string;
  readonly delta: Delta;
  readonly hint: string;
  /** La carte ouvre une vue détaillée sous les chiffres. */
  readonly opens: boolean;
}

/** **Les trois chiffres de tête** : le CA, les commandes, le panier moyen, chacun comparé. */
@Component({
  selector: 'app-revenue-figures',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldCardComponent, RouterLink],
  templateUrl: './revenue-figures.html',
  styleUrl: './revenue-figures.scss',
})
export class RevenueFigures {
  readonly report = input.required<RevenueReportView>();
  /** La vue du panier moyen est ouverte sous les chiffres. */
  readonly basketOpen = input(false);

  /** `null` retire le paramètre : la page revient au chiffre d'affaires. */
  protected readonly basketLink = computed(() => ({
    vue: this.basketOpen() ? null : BASKET_VIEW,
  }));

  protected readonly figures = computed<readonly Figure[]>(() => {
    const { current, previous } = this.report();
    return [
      {
        label: 'Chiffre d’affaires HT',
        value: formatCents(current.revenueHtCents),
        delta: deltaOf(current.revenueHtCents, previous.revenueHtCents),
        hint: `${formatCents(current.revenueTtcCents)} TTC`,
        opens: false,
      },
      {
        label: 'Commandes',
        value: current.orders.toLocaleString('fr-FR'),
        delta: deltaOf(current.orders, previous.orders),
        hint: `${previous.orders.toLocaleString('fr-FR')} sur la période précédente`,
        opens: false,
      },
      {
        label: 'Panier moyen HT',
        value:
          current.averageBasketHtCents === null ? '—' : formatCents(current.averageBasketHtCents),
        delta: deltaOf(current.averageBasketHtCents, previous.averageBasketHtCents),
        hint: 'Marchandises, sans la livraison',
        opens: true,
      },
    ];
  });
}
