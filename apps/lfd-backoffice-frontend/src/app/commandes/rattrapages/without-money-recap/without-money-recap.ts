import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { WithoutMoneyRegime } from '@lfd/contracts';
import { FoldCalloutComponent, FoldFieldComponent, FoldFieldListComponent } from 'fold-ng';

import { euros } from '../../../comptabilite/invoice-dossier-format';
import {
  WITHOUT_MONEY_SENTENCES,
  WITHOUT_MONEY_VALUE_LABELS,
} from '../../../comptabilite/without-money-wording';

/**
 * **Le récapitulatif d'un geste sans argent** (voir
 * `commandes-a-zero-et-offertes.md`, § 5) — partagé par
 * « Corriger le livré », « Des articles en plus » et « Un article remplacé »
 * quand la commande est offerte ou interne : ses totaux disent zéro, et ce
 * récapitulatif dit pourquoi, ce qu'elle vaut (avant et après le geste, ou la
 * seule valeur d'un complément), et, pour une interne, que le récapitulatif du
 * restaurant sera à réémettre.
 */
@Component({
  selector: 'app-without-money-recap',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldCalloutComponent, FoldFieldComponent, FoldFieldListComponent],
  templateUrl: './without-money-recap.html',
  styleUrl: './without-money-recap.scss',
})
export class WithoutMoneyRecap {
  readonly regime = input.required<WithoutMoneyRegime>();
  /** TTC en centimes, avant le geste ; `null` : une seule valeur (un complément). */
  readonly valueBeforeCents = input<number | null>(null);
  /** TTC en centimes, après le geste — ou la valeur du complément. */
  readonly valueAfterCents = input.required<number>();
  /** Ce que la valeur d'avant mesure. */
  readonly beforeWhat = input('bon remis');
  /** Ce que la valeur d'après mesure. */
  readonly afterWhat = input('bon corrigé');

  protected readonly sentence = computed(() => WITHOUT_MONEY_SENTENCES[this.regime()]);
  private readonly base = computed(() => WITHOUT_MONEY_VALUE_LABELS[this.regime()]);
  protected readonly beforeLabel = computed(() => `${this.base()}, ${this.beforeWhat()}`);
  protected readonly afterLabel = computed(() => `${this.base()}, ${this.afterWhat()}`);
  protected readonly before = computed(() => {
    const cents = this.valueBeforeCents();
    return cents === null ? null : `${euros(cents)} TTC`;
  });
  protected readonly after = computed(() => `${euros(this.valueAfterCents())} TTC`);
}
