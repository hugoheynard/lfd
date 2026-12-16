import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import type { FolieShopTransferView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldInlineConfirmComponent,
  FoldPanelHostService,
} from 'fold-ng';

import { NotifyService } from '../../../../notify.service';
import { PageGestures } from '../../../purchasing/data/gestures';
import type { BinChoice } from '../../data/stock-places';
import {
  ConfirmTransferPanel,
  type ConfirmTransferPanelData,
} from '../confirm-transfer-panel/confirm-transfer-panel';
import { TransferDesk } from '../data/transfer-desk';
import { receivingBlockers, shippingBlockers } from '../data/transfer-rows';
import { TransfersService } from '../data/transfers.service';
import {
  ReceiveTransferPanel,
  type ReceiveTransferPanelData,
} from '../receive-transfer-panel/receive-transfer-panel';

/**
 * **L'étape suivante d'un transfert** (`plan-stock.md`, § 5.7), ce qui la
 * retient, et les sorties : remettre en brouillon, annuler. Expédier, annuler
 * et réceptionner passent par un récapitulatif, sur un transfert relu.
 */
@Component({
  selector: 'app-transfer-steps-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldInlineConfirmComponent,
  ],
  templateUrl: './transfer-steps-card.html',
  styleUrl: './transfer-steps-card.scss',
})
export class TransferStepsCard {
  private readonly api = inject(TransfersService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly notify = inject(NotifyService);
  protected readonly desk = inject(TransferDesk);
  protected readonly gestures = new PageGestures();

  readonly transfer = input.required<FolieShopTransferView>();
  /** Les adresses de la destination, pour y ranger ce qui arrive. */
  readonly destinationBins = input<readonly BinChoice[]>([]);

  protected readonly checking = signal(false);
  readonly blockers = computed(() => this.blockersOf(this.transfer()));
  protected readonly title = computed(() => {
    switch (this.transfer().status) {
      case 'draft':
        return 'Préparer';
      case 'prepared':
        return 'Expédier';
      default:
        return 'Réceptionner';
    }
  });
  protected readonly subtitle = computed(() => {
    const { status, origin } = this.transfer();
    switch (status) {
      case 'draft':
        return `Les pièces se réservent à ${origin.name}. Vous les prendrez ensuite.`;
      case 'prepared':
        return 'Les pièces quittent le stock. C’est définitif.';
      default:
        return 'Ce qui est compté entre au stock, le reste est perdu. C’est définitif.';
    }
  });
  protected readonly cancellable = computed(() => this.transfer().status !== 'shipped');

  async prepare(): Promise<void> {
    if (this.blockers().length > 0) {
      return;
    }
    await this.gestures.run(
      'Transfert préparé : les pièces sont réservées.',
      'Le transfert n’a pas pu être préparé.',
      () => this.api.prepare(this.transfer().id),
    );
    await this.desk.refresh();
  }

  async reopen(): Promise<void> {
    await this.gestures.run(
      'Transfert remis en brouillon : les pièces ne sont plus réservées.',
      'Le transfert n’a pas pu être remis en brouillon.',
      () => this.api.reopen(this.transfer().id),
    );
    await this.desk.refresh();
  }

  async ship(): Promise<void> {
    const transfer = await this.fresh();
    if (transfer === null || transfer.status !== 'prepared') {
      return;
    }
    await this.confirm(transfer, 'ship', 'Transfert expédié : les pièces sont en route.');
  }

  async cancel(): Promise<void> {
    if (this.desk.cancelHeld() !== null) {
      return;
    }
    await this.confirm(this.transfer(), 'cancel', 'Transfert annulé.');
  }

  async receive(): Promise<void> {
    const transfer = await this.fresh();
    if (transfer === null || transfer.status !== 'shipped') {
      return;
    }
    const done = await this.panels.open<ReceiveTransferPanelData, true>(ReceiveTransferPanel, {
      data: { transfer, bins: this.destinationBins() },
    }).closed;
    await this.settled(done, 'Transfert réceptionné : les pièces sont au stock.');
  }

  private async confirm(
    transfer: FolieShopTransferView,
    gesture: ConfirmTransferPanelData['gesture'],
    success: string,
  ): Promise<void> {
    const done = await this.panels.open<ConfirmTransferPanelData, true>(ConfirmTransferPanel, {
      data: { gesture, transfer },
    }).closed;
    await this.settled(done, success);
  }

  /** Même fermé sans aboutir : la réponse a pu se perdre, ou un autre poste compter. */
  private async settled(done: true | undefined, success: string): Promise<void> {
    if (done === true) {
      this.notify.success(success);
    }
    await this.desk.refresh();
  }

  /** Relit avant le récapitulatif : un autre poste a pu compter. `null` : quelque chose retient. */
  private async fresh(): Promise<FolieShopTransferView | null> {
    if (this.blockers().length > 0 || this.checking()) {
      return null;
    }
    this.checking.set(true);
    try {
      await this.desk.refresh();
    } finally {
      this.checking.set(false);
    }
    const transfer = this.desk.transfer();
    return transfer === null || this.blockersOf(transfer).length > 0 ? null : transfer;
  }

  private blockersOf(transfer: FolieShopTransferView): readonly string[] {
    const queue = this.desk.holdsBack();
    switch (transfer.status) {
      case 'draft':
        return transfer.lines.length === 0 ? ['Ajoutez au moins un article.'] : [];
      case 'prepared':
        return shippingBlockers(transfer, queue);
      default:
        return receivingBlockers(transfer, queue);
    }
  }
}
