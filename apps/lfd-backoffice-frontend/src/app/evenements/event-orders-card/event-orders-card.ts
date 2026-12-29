import { Component, computed, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatPostalInline } from '@lfd/b2b-ui/address';
import { postalFrom } from '@lfd/b2b-ui/company';
import type { EventOrderView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldInlineConfirmComponent,
  FoldPanelHostService,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { eventDayLabel } from '../event-format';
import { linesCountLabel } from '../event-line-draft';
import { EventOrderPanel, type EventOrderPanelData } from '../event-order-panel/event-order-panel';
import { hasLivePurchaseOrder, purchaseOrdersLabel } from '../event-purchase-orders';
import { runningSupplyOrder } from '../event-supply';
import { EventsService } from '../events.service';

const COLUMNS: readonly FoldTableColumn<EventOrderView>[] = [
  { key: 'name', label: 'Commande', value: (row) => row.name },
  { key: 'day', label: 'Jour', value: (row) => eventDayLabel(row.day) },
  { key: 'time', label: 'Heure', value: (row) => row.time?.replace(':', ' h ') ?? 'À préciser' },
  { key: 'place', label: 'Où', value: placeLabel },
  {
    key: 'lines',
    label: 'Produits',
    value: ({ lines }) =>
      linesCountLabel(lines.length, lines.filter(({ incomplete }) => incomplete).length),
  },
  { key: 'bons', label: 'Bons de commande', value: purchaseOrdersLabel },
  { key: 'actions', label: 'Actions' },
];

function placeLabel({ fulfillment }: EventOrderView): string {
  if (fulfillment.method === 'pickup') {
    return `Retrait, ${fulfillment.pickupName}`;
  }
  return fulfillment.address === null
    ? 'Adresse effacée'
    : `Livraison, ${formatPostalInline(postalFrom(fulfillment.address))}`;
}

/**
 * **Les commandes d'un événement** (`documentation/evenements/les-evenements.md`,
 * § 8) : autant qu'il en faut, le même jour et au même endroit compris. Elles
 * s'ajoutent une fois le client enregistré, avec ou sans compte. Les points et
 * les adresses proposés sont ceux du compte, quand il y en a un.
 */
@Component({
  selector: 'app-event-orders-card',
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldInlineConfirmComponent,
    RouterLink,
  ],
  templateUrl: './event-orders-card.html',
  styleUrl: './event-orders-card.scss',
})
export class EventOrdersCard {
  private readonly api = inject(EventsService);
  private readonly notify = inject(NotifyService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);

  readonly eventId = input.required<string>();
  /** Le client enregistré, `null` tant qu'il ne l'est pas. */
  readonly companyId = input.required<string | null>();
  /** Un client sans compte est enregistré : ni carnet d'adresses, ni points à lui. */
  readonly guest = input(false);
  /** Les jours de l'événement, `AAAA-MM-JJ`. */
  readonly days = input.required<readonly string[]>();
  readonly orders = input.required<readonly EventOrderView[]>();
  /** `events:write` et un événement en vigueur. */
  readonly canWrite = input.required<boolean>();
  /** Une commande a changé : la page relit l'événement. */
  readonly changed = output<void>();

  protected readonly rowKey = (row: EventOrderView): string => row.id;
  /** La commande en cours de retrait. */
  protected readonly pending = signal<string | null>(null);
  /** Le client, avec ou sans compte, est dit. */
  protected readonly hasCustomer = computed(() => this.companyId() !== null || this.guest());
  /** Lire un compte demande le droit du comptoir ; sans lui, on peut encore retirer. */
  protected readonly canEdit = computed(
    () =>
      this.canWrite() &&
      this.hasCustomer() &&
      (this.companyId() === null || this.permissions.can('b2b_counter:read')),
  );
  protected readonly columns = COLUMNS;
  /** Ce qui fait refuser le retrait par l'API, avec le geste de sortie ; dit avant le clic. */
  protected keptReason(order: EventOrderView): string | null {
    const running = runningSupplyOrder(order);
    if (running !== null) {
      return `Pour la retirer, annulez d’abord la commande ${running.orderNumber} de l’atelier, puis ses bons de commande.`;
    }
    return hasLivePurchaseOrder(order)
      ? 'Pour la retirer, annulez d’abord ses bons de commande, sous « Produits ».'
      : null;
  }

  protected add(): Promise<void> {
    return this.edit({ orderId: null, source: null });
  }

  protected revise(order: EventOrderView): Promise<void> {
    return this.edit({ orderId: order.id, source: order });
  }

  /** La même commande, à enregistrer comme une nouvelle : on n'y change que le jour ou l'adresse. */
  protected duplicate(order: EventOrderView): Promise<void> {
    return this.edit({ orderId: null, source: order });
  }

  protected async archive(order: EventOrderView): Promise<void> {
    this.pending.set(order.id);
    try {
      await this.api.archiveOrder(this.eventId(), order.id);
      this.notify.success('Commande retirée.');
      this.changed.emit();
    } catch (error) {
      this.notify.refused(error, 'La commande n’a pas pu être retirée.');
    } finally {
      this.pending.set(null);
    }
  }

  /** Le panneau enregistre lui-même : fermé sans enregistrer, il ne rend rien. */
  private async edit(target: Pick<EventOrderPanelData, 'orderId' | 'source'>): Promise<void> {
    if (!this.hasCustomer()) {
      return;
    }
    const data = {
      ...target,
      eventId: this.eventId(),
      companyId: this.companyId(),
      days: this.days(),
    };
    const saved = await this.panels.open<EventOrderPanelData, boolean>(EventOrderPanel, { data })
      .closed;
    if (saved === true) {
      this.changed.emit();
    }
  }
}
