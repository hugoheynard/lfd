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
import type { BlockedRevenueView } from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldIconComponent,
  FoldLoadingStateComponent,
} from 'fold-ng';

import { CollectionProcedureService } from '../../collection-procedure.service';
import { euros } from '../../invoice-dossier-format';
import { BLOCKED_REASON_LABELS, BLOCKED_STAGES } from './blocked-revenue-wording';

/**
 * **L'argent bloqué** (demandé par Hugo le 2026-12-15) : ce qui n'a pas pu être
 * facturé et ce qui ne peut pas être prélevé, par raison, avec les clients.
 * Les montants viennent du serveur ; la carte n'additionne rien. Elle se lit à
 * part : une lecture lente ou en panne ne retient pas la prochaine clôture.
 */
@Component({
  selector: 'app-blocked-revenue-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldIconComponent,
    FoldLoadingStateComponent,
    RouterLink,
  ],
  templateUrl: './blocked-revenue-card.html',
  styleUrl: './blocked-revenue-card.scss',
})
export class BlockedRevenueCard {
  private readonly api = inject(CollectionProcedureService);

  readonly entityId = input.required<string>();

  protected readonly view = signal<BlockedRevenueView | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly euros = euros;
  protected readonly labels = BLOCKED_REASON_LABELS;

  protected readonly stages = computed(() => {
    const view = this.view();
    if (view === null) {
      return [];
    }
    const totals = {
      not_invoiced: view.notInvoicedCents,
      not_collectable: view.notCollectableCents,
      upcoming: view.upcomingCents,
    };
    return BLOCKED_STAGES.map(({ stage, title }) => ({
      stage,
      title,
      totalCents: totals[stage],
      lines: view.lines.filter((line) => line.stage === stage),
    })).filter(({ lines }) => lines.length > 0);
  });

  constructor() {
    effect(() => {
      void this.load(this.entityId());
    });
  }

  protected async load(entityId: string): Promise<void> {
    this.view.set(null);
    this.error.set(null);
    try {
      const view = await this.api.blockedRevenue(entityId);
      // L'entité a pu changer pendant la lecture : sa réponse n'est plus la bonne.
      if (entityId === this.entityId()) {
        this.view.set(view);
      }
    } catch (caught) {
      if (entityId === this.entityId()) {
        this.error.set(httpErrorMessage(caught, 'L’argent bloqué est illisible.'));
      }
    }
  }
}
