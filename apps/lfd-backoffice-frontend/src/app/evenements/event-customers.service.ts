import { inject, Injectable } from '@angular/core';

import { PermissionsStore } from '../auth/permissions.store';
import type { OrderEntryCustomer } from '../commandes/nouvelle-commande/order-entry-customer';
import {
  CommercialOrderEntrySource,
  CounterOrderEntrySource,
} from '../commandes/order-entry-sources';

/** Le client d'un événement, tel que la saisie de commande le lit déjà. */
export interface EventCustomer extends OrderEntryCustomer {
  readonly id: string;
}

/**
 * **Lire le client d'un événement** par la source que ses droits ouvrent. Un
 * compte tout juste créé est en attente : seule la fiche du Commercial
 * (`b2b_companies:read`) le montre, le comptoir ne lit que les comptes actifs.
 */
@Injectable({ providedIn: 'root' })
export class EventCustomersService {
  private readonly permissions = inject(PermissionsStore);
  private readonly commercial = inject(CommercialOrderEntrySource);
  private readonly counter = inject(CounterOrderEntrySource);

  /** `undefined` si le client est inconnu ; un refus du serveur remonte tel quel. */
  async read(companyId: string): Promise<EventCustomer | undefined> {
    const source = this.permissions.can('b2b_companies:read') ? this.commercial : this.counter;
    const customer = await source.customer(companyId);
    return customer === undefined ? undefined : { ...customer, id: companyId };
  }
}
