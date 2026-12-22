import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import type { FolieEventEventView, FolieEventTicketTypeView } from '@lfd/backoffice-contracts';
import { formatCents } from '@lfd/b2b-ui/order';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
  FoldPanelHostService,
} from 'fold-ng';

import { rateLabel } from '../data/ledger-draft';
import { manualStep, momentLabel, stepSentence, writtenSteps } from '../data/price-steps';
import {
  PriceLadderPanel,
  type PriceLadderPanelData,
} from '../price-ladder-panel/price-ladder-panel';
import {
  TicketTermsPanel,
  type TicketTermsPanelData,
} from '../ticket-terms-panel/ticket-terms-panel';

/**
 * **Les prix de chaque tarif** : départ, prix changé à la main, taux qui
 * s'applique, bornes et échelle. Tout se règle dans deux panneaux ; un tarif
 * gratuit n'a pas d'échelle.
 */
@Component({
  selector: 'app-fe-sale-prices-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
  ],
  templateUrl: './sale-prices-card.html',
  styleUrl: './sale-prices-card.scss',
})
export class SalePricesCard {
  private readonly panels = inject(FoldPanelHostService);

  readonly event = input.required<FolieEventEventView>();
  readonly editable = input(false);
  /** Un autre réglage part, ou l'événement se relit : la version affichée est périmée. */
  readonly waiting = input(false);
  readonly changed = output();

  protected readonly rows = computed(() => this.event().ticketTypes.map(rowOf));

  async openTerms(type: FolieEventTicketTypeView): Promise<void> {
    if (!this.canOpen()) {
      return;
    }
    const { closed } = this.panels.open<TicketTermsPanelData, true>(TicketTermsPanel, {
      data: { event: this.event(), type },
    });
    if ((await closed) === true) {
      this.changed.emit();
    }
  }

  async openLadder(type: FolieEventTicketTypeView): Promise<void> {
    if (!this.canOpen()) {
      return;
    }
    const { closed } = this.panels.open<PriceLadderPanelData, true>(PriceLadderPanel, {
      data: { event: this.event(), type },
    });
    if ((await closed) === true) {
      this.changed.emit();
    }
  }

  private canOpen(): boolean {
    return this.editable() && !this.waiting();
  }
}

function rowOf(type: FolieEventTicketTypeView) {
  const { name, priceCents, resolvedVatRatePercent: rate, floorCents, ceilingCents } = type;
  return {
    type,
    name: name.fr,
    paid: priceCents > 0,
    base: priceCents === 0 ? 'Gratuit' : formatCents(priceCents),
    manual: manualLabel(type),
    rate: rate === null ? null : `${rateLabel(rate)} %`,
    floor: boundLabel(floorCents),
    ceiling: boundLabel(ceilingCents),
    steps: writtenSteps(type).map((step) => ({ id: step.id, sentence: stepSentence(step) })),
  };
}

/** « 25,00 €, depuis le jeu. 17 déc. 2026 à 22:00 ». */
function manualLabel(type: FolieEventTicketTypeView): string | null {
  const step = manualStep(type);
  if (step === null) {
    return null;
  }
  const price = formatCents(step.priceCents);
  return step.fromAt === null ? price : `${price}, depuis le ${momentLabel(step.fromAt)}`;
}

function boundLabel(cents: number | null): string {
  return cents === null ? 'Pas de limite' : formatCents(cents);
}
