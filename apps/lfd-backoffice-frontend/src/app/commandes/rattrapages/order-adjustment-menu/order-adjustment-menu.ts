import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  type Type,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { OrderAdjustmentStateView } from '@lfd/contracts';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldDropdownComponent,
  FoldDropdownItemComponent,
  FoldIconComponent,
  FoldPanelHostService,
  type FoldPanelContent,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { NotifyService } from '../../../notify.service';
import { AccountingAdjustmentsService } from '../../../comptabilite/accounting-adjustments.service';
import { ProposalCard } from '../proposal-card/proposal-card';
import { gestureConfirmation, isGestureOutcome, type GestureOutcome } from '../gesture-outcome';
import { DeliveredCorrectionDialog } from '../delivered-correction-dialog/delivered-correction-dialog';
import type { DeliveredGestureDialogData } from '../delivered-gesture';
import { DeliveredSupplementDialog } from '../delivered-supplement-dialog/delivered-supplement-dialog';
import {
  ObservedCancellationDialog,
  type ObservedCancellationDialogData,
} from '../observed-cancellation-dialog/observed-cancellation-dialog';
import { SubstitutionDialog } from '../substitution-dialog/substitution-dialog';

/** Ce que la fiche passe au menu : la commande, et le nom qu'on lit en tête du dialogue. */
export interface OrderAdjustmentMenuOrder {
  readonly id: string;
  readonly orderNumber: string;
  readonly customerLabel: string;
}

/**
 * **Le menu « Rattrapage » de la fiche d'une commande**
 * (`plan-rattrapages-dans-commandes.md`, lot R2) : les gestes de rattrapage,
 * là où l'on regarde la commande, avec la règle des gestes du pointage — le
 * droit d'écrire, une commande ni pointée ni sous une proposition vivante ;
 * « Revoir le bon remis » demande en plus une commande remise
 * (`plan-revoir-le-bon-remis.md`, lot C) ; les trois anciens gestes du livré
 * ne s'offrent plus que pour reprendre un brouillon ouvert, dans leur
 * ancienne fenêtre (§ 2.10). Ce que le
 * menu ouvre, l'aperçu du geste peut encore le refuser : c'est lui qui a le
 * dernier mot, et son refus se lit dans le dialogue.
 *
 * Une proposition vivante se montre en tête, telle que « Rattrapages à
 * valider » la montre ; on la décide depuis cet onglet, où vivent Valider et
 * Refuser. Le menu ne lit rien sans le droit de lire les rattrapages.
 */
@Component({
  selector: 'app-order-adjustment-menu',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldDropdownComponent,
    FoldDropdownItemComponent,
    FoldIconComponent,
    ProposalCard,
  ],
  templateUrl: './order-adjustment-menu.html',
  styleUrl: './order-adjustment-menu.scss',
})
export class OrderAdjustmentMenu {
  readonly order = input.required<OrderAdjustmentMenuOrder>();
  /** Dans la bande de tête : une proposition y tient en un badge, pas en carte. */
  readonly compact = input(false);

  private readonly api = inject(AccountingAdjustmentsService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);
  private readonly notify = inject(NotifyService);

  private readonly canRead = this.permissions.can('b2b_accounting_adjustments:read');
  private readonly canWrite = this.permissions.can('b2b_accounting_adjustments:write');
  protected readonly state = signal<OrderAdjustmentStateView | null>(null);
  protected readonly loadError = signal<string | null>(null);
  /** Les anciens gestes du livré qui ont un brouillon vivant : l'état les nomme. */
  protected readonly oldDrafts = computed(() => {
    const drafts = this.state()?.draftGestures ?? [];
    return {
      correction: drafts.includes('delivered_correction'),
      supplement: drafts.includes('supplement'),
      substitution: drafts.includes('substitution'),
    };
  });

  /** La règle des gestes du pointage : ni pointée, ni sous une proposition vivante. */
  protected readonly open = computed(() => {
    const state = this.state();
    return this.canWrite && state !== null && !state.pointed && state.pendingProposal === null;
  });
  /** Les trois gestes du livré : une commande remise. */
  protected readonly handedOver = computed(() => this.open() && this.state()?.receivedOn !== null);

  constructor() {
    effect(() => {
      const orderId = this.order().id;
      untracked(() => void this.load(orderId));
    });
  }

  protected async load(orderId: string = this.order().id): Promise<void> {
    if (!this.canRead) {
      return;
    }
    this.loadError.set(null);
    try {
      this.state.set(await this.api.orderAdjustmentState(orderId));
    } catch {
      this.loadError.set('Les rattrapages de cette commande n’ont pas pu être lus.');
    }
  }

  /** Le panneau se charge au clic : il ne pèse pas sur le chargement de l'application. */
  protected async review(): Promise<void> {
    const { DeliveredReviewDialog } =
      await import('../delivered-review-dialog/delivered-review-dialog');
    await this.run<DeliveredGestureDialogData>(DeliveredReviewDialog, {
      ...this.dialogData(),
      draftGestures: this.state()?.draftGestures ?? [],
    });
  }

  protected async cancel(): Promise<void> {
    const order = this.order();
    await this.run<ObservedCancellationDialogData>(ObservedCancellationDialog, {
      orderId: order.id,
      orderNumber: order.orderNumber,
      payerName: order.customerLabel,
      keptChoices: [],
      keptScope: 'order',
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
    return { orderId: order.id, orderNumber: order.orderNumber, payerName: order.customerLabel };
  }

  /**
   * Le dialogue s'empile (`stack`) : la fiche ouverte en panneau reste
   * dessous. Un geste fait se dit (appliqué ou proposé), et le menu se relit — la
   * proposition paraît alors en tête.
   */
  private async run<D>(dialog: Type<FoldPanelContent<D>>, data: D): Promise<void> {
    if (!this.open()) {
      return;
    }
    const done = await this.panels.open<D, GestureOutcome | undefined>(dialog, {
      stack: true,
      data,
    }).closed;
    if (isGestureOutcome(done)) {
      this.notify.success(gestureConfirmation(done));
      await this.load();
    }
  }
}
