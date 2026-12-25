import { Component, computed, input, output } from '@angular/core';
import type { GiftOfferView } from '@lfd/backoffice-contracts';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
} from 'fold-ng';

import {
  audienceLabel,
  giftsPhrase,
  ordersPhrase,
  paidPhrase,
  ruleLabel,
  stateLabel,
  stateVariant,
  windowPhrase,
} from '../gift-offer-words';

/**
 * **Une offre cadeau, lue d'un coup d'œil** : ses termes, son état, et où elle
 * en est. Elle affiche et demande ; la page écrit.
 */
@Component({
  selector: 'app-gift-offer-card',
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
  ],
  templateUrl: './gift-offer-card.html',
  styleUrl: './gift-offer-card.scss',
})
export class GiftOfferCard {
  readonly offer = input.required<GiftOfferView>();
  /** Le nom de l'opération, ou sa clé quand il ne se lit pas. */
  readonly operation = input.required<string>();
  readonly canWrite = input.required<boolean>();
  /** Une suspension ou une reprise est en vol. */
  readonly busy = input(false);
  /** Le refus du serveur sur cette offre, tel quel. */
  readonly refusal = input<string | null>(null);

  readonly edited = output<void>();
  readonly paused = output<void>();
  readonly resumed = output<void>();

  protected readonly title = computed(() => this.offer().itemName ?? 'Article absent du catalogue');
  protected readonly stateLabel = computed(() => stateLabel(this.offer().state));
  protected readonly stateVariant = computed(() => stateVariant(this.offer().state));
  protected readonly orders = computed(() => ordersPhrase(this.offer()));
  protected readonly paid = computed(() => paidPhrase(this.offer().tally));
  protected readonly gifts = computed(() => giftsPhrase(this.offer()));
  protected readonly rule = computed(() => ruleLabel(this.offer().rule));
  protected readonly audience = computed(() => audienceLabel(this.offer().audience));
  protected readonly window = computed(() => windowPhrase(this.offer()));
  protected readonly editable = computed(() => this.canWrite() && this.offer().archivedAt === null);
}
