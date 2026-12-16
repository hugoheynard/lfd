import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import type { FolieShopReceiptView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldPanelHostService,
} from 'fold-ng';

import { NotifyService } from '../../../../notify.service';
import { ReceiptDesk } from '../data/receipt-desk';
import { validationBlockers } from '../data/receipt-rows';
import {
  ValidateReceiptPanel,
  type ValidateReceiptPanelData,
} from '../validate-receipt-panel/validate-receipt-panel';

/**
 * **Ce qui manque pour valider**, ou le geste (`plan-stock.md`, § 5.6). Une
 * lecture encore sur ce poste retient la validation, avec sa raison : elle
 * n'entrerait plus dans une réception validée.
 */
@Component({
  selector: 'app-receipt-validation-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldCardComponent, FoldElementTitleComponent],
  templateUrl: './receipt-validation-card.html',
  styleUrl: './receipt-validation-card.scss',
})
export class ReceiptValidationCard {
  private readonly desk = inject(ReceiptDesk);
  private readonly panels = inject(FoldPanelHostService);
  private readonly notify = inject(NotifyService);

  readonly receipt = input.required<FolieShopReceiptView>();

  readonly blockers = computed(() => validationBlockers(this.receipt(), this.desk.holdsBack()));
  protected readonly checking = signal(false);

  /** Relit d'abord : un autre poste a pu compter depuis. */
  async validate(): Promise<void> {
    if (this.blockers().length > 0 || this.checking()) {
      return;
    }
    this.checking.set(true);
    try {
      await this.desk.refresh();
    } finally {
      this.checking.set(false);
    }
    const receipt = this.desk.receipt();
    if (receipt === null || receipt.status !== 'counting' || this.blocked(receipt)) {
      return;
    }
    const done = await this.panels.open<ValidateReceiptPanelData, true>(ValidateReceiptPanel, {
      data: { receipt },
    }).closed;
    if (done === true) {
      this.notify.success('Réception validée : les pièces sont au stock.');
    }
    // Même fermé sans valider : la réponse a pu se perdre, ou un autre poste compter.
    await this.desk.refresh();
  }

  private blocked(receipt: FolieShopReceiptView): boolean {
    return validationBlockers(receipt, this.desk.holdsBack()).length > 0;
  }
}
