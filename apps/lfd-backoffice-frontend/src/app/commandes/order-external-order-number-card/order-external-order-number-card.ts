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
import { AdminCompaniesService } from '../../comptes-clients/admin-companies.service';
import {
  ExternalOrderNumberDialog,
  type ExternalOrderNumberDialogData,
} from '../external-order-number-dialog/external-order-number-dialog';
import { EXTERNAL_ORDER_NUMBER_LABEL } from '../external-order-number';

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
 * (plan du numéro externe, X5 et X7) : le numéro de son bon de commande, et le
 * geste qui le pose, le change ou l'efface tant que la comptabilité n'a pas
 * pris la commande.
 *
 * Le réglage se lit sur la société DE LA COMMANDE (un site a le sien, ou suit
 * son principal), sous le droit de lire la fiche client. La carte paraît dès
 * que la commande porte une référence, ou que sa société en donne ; rien
 * sinon. La correction demande `b2b_place_order:write`, le droit de la route.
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

  private readonly companies = inject(AdminCompaniesService);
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
        if (companyId === null || !this.permissions.can('b2b_companies:read')) {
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
      const view = await this.companies.externalOrderNumberScope(companyId);
      this.scope.set({ kind: 'ready', accepted: view.effective });
    } catch {
      this.scope.set({ kind: 'failed' });
    }
  }
}
