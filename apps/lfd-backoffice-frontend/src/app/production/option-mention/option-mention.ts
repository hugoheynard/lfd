import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { FoldBadgeComponent } from 'fold-ng';
import type { LineOptionMention, OrderSaleUnit } from '@lfd/contracts';
import { staffOptionMention } from '@lfd/b2b-ui/line-options';

/**
 * **Les options d'une ligne, au poste** — « Tranchage : 2 × tranché », sur la
 * fiche d'atelier et au colisage, avec les mots des papiers. Rien sans option.
 */
@Component({
  selector: 'app-option-mention',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldBadgeComponent],
  templateUrl: './option-mention.html',
  styleUrl: './option-mention.scss',
})
export class OptionMention {
  readonly line = input.required<{
    readonly quantity: number;
    readonly saleUnit: OrderSaleUnit;
    readonly options?: readonly LineOptionMention[];
  }>();

  protected readonly said = computed(() => staffOptionMention(this.line(), this.line().options));
}
