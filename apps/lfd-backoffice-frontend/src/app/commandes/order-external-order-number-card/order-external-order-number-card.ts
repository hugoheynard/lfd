import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import type { AdminOrderView } from '@lfd/contracts';
import { SectionTitle } from '@lfd/b2b-ui/order';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
  FoldPanelHostService,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import {
  ExternalOrderNumberDialog,
  type ExternalOrderNumberDialogData,
} from '../external-order-number-dialog/external-order-number-dialog';
import { EXTERNAL_ORDER_NUMBER_LABEL } from '../external-order-number';
import { AdminOrdersService } from '../orders.service';

/** Ce que la carte lit de la commande. */
export type ExternalOrderNumberOrder = Pick<
  AdminOrderView,
  'id' | 'orderNumber' | 'companyId' | 'externalOrderNumber'
>;

/** Ce que la carte sait du réglage de la société : pas lu, lu, ou illisible. */
type ScopeState =
  | { readonly kind: 'none' }
  | { readonly kind: 'ready'; readonly accepted: boolean }
  | { readonly kind: 'failed' };

/**
 * **La référence de commande donnée par le client** sur la fiche commande
 * (`reference-de-commande-du-client.md`, § 3 et § 8) : le numéro de son bon de commande, et le
 * geste qui le pose, le change ou l'efface tant que la comptabilité n'a pas
 * pris la commande.
 *
 * Le réglage se lit sur la société DE LA COMMANDE (un site a le sien, ou suit
 * son principal), par la route de la saisie : le même droit que la correction,
 * `b2b_place_order:write`. Sans ce droit, rien ne se lit et la carte ne paraît
 * que si la commande porte une référence. Elle paraît sinon dès que sa
 * société en donne ; rien quand ni l'une ni l'autre.
 */
@Component({
  selector: 'app-order-external-order-number-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    SectionTitle,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
  ],
  templateUrl: './order-external-order-number-card.html',
})
export class OrderExternalOrderNumberCard {
  readonly order = input.required<ExternalOrderNumberOrder>();
  /** La correction est enregistrée : la fiche se relit. */
  readonly corrected = output();

  private readonly orders = inject(AdminOrdersService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);

  protected readonly label = EXTERNAL_ORDER_NUMBER_LABEL;
  protected readonly scope = signal<ScopeState>({ kind: 'none' });

  protected readonly reference = computed(() => this.order().externalOrderNumber);

  private readonly accepted = computed(() => {
    const scope = this.scope();
    return scope.kind === 'ready' && scope.accepted;
  });

  protected readonly shown = computed(
    () => this.reference() !== undefined || this.accepted() || this.scope().kind === 'failed',
  );

  protected readonly canCorrect = computed(() => this.permissions.can('b2b_place_order:write'));

  constructor() {
    effect(() => {
      const companyId = this.order().companyId;
      untracked(() => {
        if (companyId === null || !this.canCorrect()) {
          this.scope.set({ kind: 'none' });
          return;
        }
        void this.read(companyId);
      });
    });
  }

  protected correct(): void {
    const order = this.order();
    const scope = this.scope();
    const data: ExternalOrderNumberDialogData = {
      orderId: order.id,
      orderNumber: order.orderNumber,
      current: order.externalOrderNumber,
      accepted: scope.kind === 'ready' ? scope.accepted : null,
    };
    const ref = this.panels.open<ExternalOrderNumberDialogData, boolean>(
      ExternalOrderNumberDialog,
      { data },
    );
    void ref.closed.then((saved) => {
      if (saved === true) {
        this.corrected.emit();
      }
    });
  }

  private async read(companyId: string): Promise<void> {
    try {
      const accepted = await this.orders.externalOrderNumberAccepted(companyId);
      this.scope.set({ kind: 'ready', accepted });
    } catch {
      this.scope.set({ kind: 'failed' });
    }
  }
}
