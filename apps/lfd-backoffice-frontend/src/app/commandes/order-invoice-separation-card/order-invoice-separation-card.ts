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
import { RouterLink } from '@angular/router';
import type { AdminOrderView } from '@lfd/contracts';
import type { InvoiceSeparationView } from '@lfd/backoffice-contracts';
import { SectionTitle } from '@lfd/b2b-ui/order';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { AdminOrdersService } from '../orders.service';

/** Ce que la carte lit de la commande. */
export type InvoiceSeparationOrder = Pick<AdminOrderView, 'id' | 'companyId' | 'settlement'>;

/** Ce que la carte sait de la facturation : rien à lire, lue, ou illisible. */
type SeparationState =
  | { readonly kind: 'none' }
  | { readonly kind: 'ready'; readonly view: InvoiceSeparationView }
  | { readonly kind: 'failed' };

/**
 * **La facture d'une commande au compte** : la facture habituelle du client,
 * ou la sienne à part, et le geste qui passe de l'une à l'autre tant que rien
 * n'est facturé.
 *
 * Le serveur juge : il dit si la commande est concernée, et pourquoi le choix
 * ne peut plus changer. Seule une commande au compte d'une société se lit ;
 * les autres n'ont jamais de facture de période.
 */
@Component({
  selector: 'app-order-invoice-separation-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    SectionTitle,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
  ],
  templateUrl: './order-invoice-separation-card.html',
})
export class OrderInvoiceSeparationCard {
  readonly order = input.required<InvoiceSeparationOrder>();
  /** Le choix est enregistré : la fiche se relit, et la carte avec elle. */
  readonly changed = output();

  private readonly orders = inject(AdminOrdersService);
  private readonly permissions = inject(PermissionsStore);

  private readonly state = signal<SeparationState>({ kind: 'none' });
  protected readonly saving = signal(false);
  /** Le refus du serveur au dernier geste, en clair. */
  protected readonly error = signal<string | null>(null);

  protected readonly failed = computed(() => this.state().kind === 'failed');

  /** La facturation à montrer ; `null` : la commande n'est pas concernée. */
  protected readonly shown = computed(() => {
    const state = this.state();
    return state.kind === 'ready' && state.view.concerned ? state.view : null;
  });

  protected readonly canWrite = computed(() => this.permissions.can('b2b_place_order:write'));

  protected readonly canChoose = computed(() => this.canWrite() && this.shown()?.refusal === null);

  /**
   * La période de la facture prévue. Sans période, l'attente de la remise ne se
   * dit que si le choix est encore ouvert : une commande engagée autrement
   * (prélevée, réglée, au devis) n'en a pas non plus, et son refus dit pourquoi.
   */
  protected readonly period = computed(() => {
    const view = this.shown();
    if (view === null) {
      return null;
    }
    return (
      view.expectedPeriodLabel ?? (view.refusal === null ? 'Attend la remise de la commande' : null)
    );
  });

  constructor() {
    effect(() => {
      const order = this.order();
      untracked(() => {
        this.error.set(null);
        if (order.companyId === null || order.settlement !== 'account') {
          this.state.set({ kind: 'none' });
          return;
        }
        void this.read(order);
      });
    });
  }

  protected async choose(separate: boolean): Promise<void> {
    if (this.saving()) {
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    try {
      await this.orders.setInvoiceSeparation(this.order().id, { separate });
      this.changed.emit();
    } catch (error) {
      this.error.set(httpErrorMessage(error, 'Le choix n’a pas été enregistré. Réessayez.'));
    } finally {
      this.saving.set(false);
    }
  }

  /** Une réponse arrivée après un changement de commande est ignorée. */
  private async read(order: InvoiceSeparationOrder): Promise<void> {
    let next: SeparationState;
    try {
      next = { kind: 'ready', view: await this.orders.invoiceSeparation(order.id) };
    } catch {
      next = { kind: 'failed' };
    }
    if (this.order() === order) {
      this.state.set(next);
    }
  }
}
