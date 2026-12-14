import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  type Type,
} from '@angular/core';
import type { PointageOrderView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldLinkComponent,
  FoldPanelHostService,
  type FoldPanelContent,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import type { DeliveredGestureDialogData } from '../delivered-gesture';
import { isGestureOutcome, type GestureOutcome } from '../gesture-outcome';
import { DeliveredCorrectionDialog } from '../delivered-correction-dialog/delivered-correction-dialog';
import { DeliveredSupplementDialog } from '../delivered-supplement-dialog/delivered-supplement-dialog';
import {
  ObservedCancellationDialog,
  type KeptOrderChoice,
  type ObservedCancellationDialogData,
} from '../observed-cancellation-dialog/observed-cancellation-dialog';
import { SubstitutionDialog } from '../substitution-dialog/substitution-dialog';

/**
 * **Les rattrapages d'un bon, depuis son client dans sa clôture** (plan
 * `le-pointage-et-les-rattrapages.md`) : « Constater
 * l'annulation » sur un bon pas pointé qu'aucune proposition n'attend ; et,
 * sur un bon remis (sa date de réception est posée), « Revoir le bon remis »
 * (`plan-revoir-le-bon-remis.md`, lot C). Les trois anciens gestes du livré ne
 * s'offrent plus que pour reprendre leur brouillon ouvert, dans leur ancienne
 * fenêtre (§ 2.10). Chacun ouvre son dialogue par-dessus le panneau.
 *
 * Tous demandent `b2b_accounting_adjustments:write`. Une proposition faite,
 * le bon porte l'écart « un rattrapage proposé attend sa validation » :
 * aucun geste ne s'y offre plus jusqu'à la décision. `proposed` dit au
 * panneau de l'annoncer et de se relire.
 */
@Component({
  selector: 'app-order-adjustment-gestures',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldLinkComponent],
  templateUrl: './order-adjustment-gestures.html',
  styleUrl: './order-adjustment-gestures.scss',
})
export class OrderAdjustmentGestures {
  readonly order = input.required<PointageOrderView>();
  readonly payerName = input.required<string>();
  /** Les bons du client dans cette clôture, celui-ci compris : la commande gardée d'un doublon. */
  readonly siblings = input.required<readonly KeptOrderChoice[]>();
  readonly disabled = input(false);
  /**
   * Une commande offerte, ouverte depuis le pointage sans en faire partie
   * (voir `commandes-a-zero-et-offertes.md`, § 7) : seuls les trois
   * gestes du livré, jamais « Constater l'annulation ».
   */
  readonly deliveredOnly = input(false);
  /** Un geste est fait : appliqué, ou proposé à une autre personne. */
  readonly proposed = output<GestureOutcome>();

  private readonly panels = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);

  /** Pas pointé, aucune proposition qui attend, le droit d'écrire. */
  protected readonly open = computed(() => {
    const order = this.order();
    return (
      this.permissions.can('b2b_accounting_adjustments:write') &&
      order.pointage === null &&
      !order.gaps.includes('proposal_pending')
    );
  });
  /** « Constater l'annulation » : un bon du pointage, pas une offerte. */
  protected readonly cancellable = computed(() => this.open() && !this.deliveredOnly());
  /** Remis : la commande a sa date de réception, posée à sa première remise. */
  protected readonly handedOver = computed(() => this.open() && this.order().receivedOn !== null);
  /** Un brouillon ouvert d'un ancien geste : il se reprend dans son ancienne fenêtre. */
  protected readonly oldDrafts = computed(() => {
    const drafts = this.order().draftGestures;
    return {
      correction: drafts.includes('delivered_correction'),
      supplement: drafts.includes('supplement'),
      substitution: drafts.includes('substitution'),
    };
  });

  /** « Constater l'annulation », avec les autres bons du client pour la commande gardée. */
  protected async cancel(): Promise<void> {
    if (!this.cancellable()) {
      return;
    }
    const order = this.order();
    await this.run<ObservedCancellationDialogData>(ObservedCancellationDialog, {
      orderId: order.orderId,
      orderNumber: order.orderNumber,
      payerName: this.payerName(),
      keptChoices: this.siblings().filter((choice) => choice.orderId !== order.orderId),
    });
  }

  /** Le panneau se charge au clic : il ne pèse pas sur le chargement de l'application. */
  protected async review(): Promise<void> {
    const { DeliveredReviewDialog } =
      await import('../delivered-review-dialog/delivered-review-dialog');
    await this.run<DeliveredGestureDialogData>(DeliveredReviewDialog, {
      ...this.dialogData(),
      draftGestures: this.order().draftGestures,
    });
  }

  protected async correct(): Promise<void> {
    await this.run<DeliveredGestureDialogData>(DeliveredCorrectionDialog, this.dialogData());
  }

  protected async supplement(): Promise<void> {
    await this.run<DeliveredGestureDialogData>(DeliveredSupplementDialog, this.dialogData());
  }

  protected async substitute(): Promise<void> {
    await this.run<DeliveredGestureDialogData>(SubstitutionDialog, this.dialogData());
  }

  private dialogData(): DeliveredGestureDialogData {
    const order = this.order();
    return { orderId: order.orderId, orderNumber: order.orderNumber, payerName: this.payerName() };
  }

  /** Le dialogue s'empile sur le panneau ; seul un succès se dit. */
  private async run<D>(dialog: Type<FoldPanelContent<D>>, data: D): Promise<void> {
    if (!this.open()) {
      return;
    }
    const done = await this.panels.open<D, GestureOutcome | undefined>(dialog, {
      stack: true,
      data,
    }).closed;
    if (isGestureOutcome(done)) {
      this.proposed.emit(done);
    }
  }
}
