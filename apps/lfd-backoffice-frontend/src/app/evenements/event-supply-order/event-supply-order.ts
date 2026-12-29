import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { EventOrderView } from '@lfd/backoffice-contracts';
import { FoldBadgeComponent, FoldButtonComponent, FoldCalloutComponent } from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { eventDayLabel } from '../event-format';
import type { PurchaseOrderRow } from '../event-purchase-orders';
import {
  otherDaySentence,
  supplyEntryParams,
  supplyStandingOf,
  supplyStateOf,
} from '../event-supply';

/**
 * **La commande à l'atelier**, sous son bon : « Commander », puis le numéro, l'état
 * et le jour de la commande passée, et ce qui la sépare du bon. Rien pour une autre
 * entité. Elle ne parle pas au serveur : la commande se passe et s'annule ailleurs.
 */
@Component({
  selector: 'app-event-supply-order',
  imports: [FoldBadgeComponent, FoldButtonComponent, FoldCalloutComponent, RouterLink],
  templateUrl: './event-supply-order.html',
  styleUrl: './event-supply-order.scss',
})
export class EventSupplyOrder {
  private readonly permissions = inject(PermissionsStore);

  readonly eventId = input.required<string>();
  readonly order = input.required<EventOrderView>();
  readonly row = input.required<PurchaseOrderRow>();
  /** Les fournisseurs qui sont notre atelier. */
  readonly workshops = input.required<ReadonlySet<string>>();
  /** `events:write` et un événement en vigueur. */
  readonly canWrite = input.required<boolean>();
  /** Le client a un compte : son devis se facture dans l'application, la commande ferait double. */
  readonly customerHasAccount = input.required<boolean>();

  protected readonly standing = computed(() =>
    supplyStandingOf(this.order(), this.row(), this.workshops()),
  );
  private readonly mayOrder = computed(
    () => this.canWrite() && this.permissions.can('b2b_place_order:write'),
  );
  /** Ce qui manque pour commander, dit à la place du bouton. */
  protected readonly hold = computed(() => {
    if (!this.mayOrder() || (this.standing()?.offer ?? 'none') === 'none') {
      return null;
    }
    if (this.customerHasAccount()) {
      return 'Le client a un compte : son devis se facture dans l’application, cette commande ne se passe donc pas depuis le bon.';
    }
    return this.permissions.can('b2b_counter:read')
      ? null
      : 'Commander demande aussi le droit de lecture « Comptoir » (b2b_counter:read), pour choisir la personne.';
  });
  protected readonly action = computed(() => {
    const standing = this.standing();
    if (standing === null || standing.bonId === null || standing.offer === 'none') {
      return null;
    }
    return this.mayOrder() && this.hold() === null
      ? {
          label: standing.offer === 'first' ? 'Commander' : 'Commander de nouveau',
          params: supplyEntryParams(this.eventId(), this.order().id, standing.bonId),
        }
      : null;
  });
  protected readonly canOpenOrder = computed(() => this.permissions.can('b2b_orders:read'));
  protected readonly stateOf = supplyStateOf;
  protected readonly dayLabel = eventDayLabel;
  protected readonly otherDay = computed(() => {
    const day = this.standing()?.otherDay ?? null;
    return day === null ? null : otherDaySentence(day, this.order().day);
  });
}
