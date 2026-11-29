import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { OrderCutoffView } from '@lfd/contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
} from 'fold-ng';

import { cutoffSentence, graceSentence } from '../cutoffs-section/cutoff-format';
import { OrderCutoffsService } from '../order-cutoffs.service';

/** Ce que l'heure limite en vigueur dit : lue, pas encore posée, ou non lue. */
type Deadline =
  | { readonly kind: 'pending' }
  | { readonly kind: 'read'; readonly rule: OrderCutoffView | null }
  | { readonly kind: 'unread' };

/**
 * **Les règles du code** — un encadré en lecture sur « Qui commande »
 * (`documentation/commandes/passation/plan-qui-commande-et-comment.md`,
 * § 3.6) : le règlement par saisie, le particulier noté par l'équipe, le
 * panier récurrent, le reliquat, et l'heure limite du moment. Rien ne s'y
 * règle : ce sont des décisions, pas des réglages.
 *
 * L'heure limite se lit sous `lfc_order_settings:read`, comme sa page ; sans
 * ce droit, la ligne n'est pas posée.
 */
@Component({
  selector: 'app-ordering-code-rules-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    RouterLink,
  ],
  templateUrl: './ordering-code-rules-card.html',
  styleUrl: './ordering-code-rules-card.scss',
})
export class OrderingCodeRulesCard {
  private readonly cutoffs = inject(OrderCutoffsService);

  /** Lire l'heure limite : sous `lfc_order_settings:read`. */
  readonly showDeadline = input.required<boolean>();

  protected readonly deadline = signal<Deadline>({ kind: 'pending' });

  /** « La veille à 23:00, + 1 h de rattrapage », ou ce qui en tient lieu. */
  protected readonly deadlineSentence = computed(() => {
    const deadline = this.deadline();
    if (deadline.kind !== 'read') {
      return null;
    }
    if (deadline.rule === null) {
      return 'pas encore posée.';
    }
    const grace = graceSentence(deadline.rule);
    return `${cutoffSentence(deadline.rule).toLowerCase()}${grace === null ? '' : `, ${grace}`}.`;
  });

  constructor() {
    effect(() => {
      if (this.showDeadline()) {
        void this.loadDeadline();
      }
    });
  }

  protected async loadDeadline(): Promise<void> {
    try {
      this.deadline.set({ kind: 'read', rule: await this.cutoffs.general() });
    } catch {
      this.deadline.set({ kind: 'unread' });
    }
  }
}
