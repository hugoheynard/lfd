import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import type { AdminOrderCancellability, AdminOrderRevisability } from '@lfd/contracts';
import { httpErrorCode, httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldDangerZoneComponent,
  FoldPanelHostService,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { OrderCancelDialog } from '../order-cancel-dialog/order-cancel-dialog';
import { AdminOrdersService } from '../orders.service';

/**
 * Le seul refus dont le message serveur ne dit rien : `AppErrorFilter` masque
 * celui d'une `TechnicalError` (plan, C3 « écarts », 2) — l'écran dit donc la
 * phrase d'après le code.
 */
const NOT_RECORDED = 'orders.cancel.not_recorded';
const NOT_RECORDED_SENTENCE =
  "Le paiement a été fermé chez Stripe mais l'annulation n'a pas pu être enregistrée. Relancez l'annulation.";

/**
 * **Annuler une commande** depuis son détail staff (doc
 * `documentation/commandes/annulation/annulation-par-le-staff.md`, C3.8).
 *
 * Absent sans `b2b_cancel_order:write`. Désactivé, avec la phrase du serveur
 * À L'ÉCRAN, quand la commande ne s'annule plus : un tooltip ne se lit pas au
 * téléphone. Le bouton ouvre la confirmation au centre de l'écran, avec le motif
 * (`OrderCancelDialog`).
 */
@Component({
  selector: 'app-order-cancel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldCalloutComponent, FoldDangerZoneComponent],
  templateUrl: './order-cancel.html',
  styleUrl: './order-cancel.scss',
})
export class OrderCancelComponent {
  readonly orderId = input.required<string>();
  readonly orderNumber = input.required<string>();
  readonly cancellability = input.required<AdminOrderCancellability>();

  /**
   * Ce que le serveur dit de la modification. Quand elle est bloquée pour la
   * MÊME raison, la bande de tête la dit déjà : la zone se tait.
   */
  readonly revisability = input.required<AdminOrderRevisability>();

  /** L'annulation est enregistrée : au parent de relire le détail. */
  readonly cancelled = output<void>();

  private readonly api = inject(AdminOrdersService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);

  protected readonly allowed = computed(() => this.permissions.can('b2b_cancel_order:write'));

  /** La raison du serveur quand elle ne s'annule pas, sinon `null`. */
  protected readonly blocker = computed(() => {
    const c = this.cancellability();
    return c.cancellable ? null : c.reason;
  });

  /** La zone a-t-elle quelque chose à dire ? Rien quand la bande dit déjà la même raison. */
  protected readonly shown = computed(() => {
    const why = this.blocker();
    const revise = this.revisability();
    return why === null || revise.revisable || revise.reason !== why;
  });

  /** Un refus arrivé après la fermeture de la fenêtre : il se dit ici, sinon il se perdrait. */
  protected readonly error = signal<string | null>(null);

  protected ask(): void {
    const c = this.cancellability();
    if (!c.cancellable) {
      return;
    }
    this.error.set(null);
    let closed = false;
    const ref = this.panels.open(OrderCancelDialog, {
      data: {
        orderNumber: this.orderNumber(),
        voucherSentence: c.voucher?.sentence ?? null,
        refundSentence: c.refund?.sentence ?? null,
        cancel: async (reason: string) => {
          const refusal = await this.cancel(reason);
          if (closed) {
            this.error.set(refusal);
          }
          return refusal;
        },
      },
    });
    void ref.closed.then(() => {
      closed = true;
    });
  }

  /** Annule ; rend la phrase du refus, ou `null` quand c'est enregistré. */
  private async cancel(reason: string): Promise<string | null> {
    try {
      await this.api.cancel(this.orderId(), { reason });
    } catch (caught) {
      return httpErrorCode(caught) === NOT_RECORDED
        ? NOT_RECORDED_SENTENCE
        : httpErrorMessage(caught, "L'annulation n'a pas abouti. Réessayez.");
    }
    this.cancelled.emit();
    return null;
  }
}
