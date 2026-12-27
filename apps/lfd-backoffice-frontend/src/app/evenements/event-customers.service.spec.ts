import { TestBed } from '@angular/core/testing';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../auth/permissions.store';
import type { OrderEntryCustomer } from '../commandes/nouvelle-commande/order-entry-customer';
import {
  CommercialOrderEntrySource,
  CounterOrderEntrySource,
} from '../commandes/order-entry-sources';
import { EventCustomersService } from './event-customers.service';

function customer(displayName: string): OrderEntryCustomer {
  return {
    displayName,
    status: 'pending',
    settlesOnAccount: false,
    payerIsPublic: false,
    payerIsInHouse: false,
    addresses: [],
    buyers: [],
    preferredPickupId: null,
  };
}

function serviceWith(granted: readonly StaffPermission[]): EventCustomersService {
  TestBed.configureTestingModule({
    providers: [
      { provide: PermissionsStore, useValue: { can: (p: StaffPermission) => granted.includes(p) } },
      {
        provide: CommercialOrderEntrySource,
        useValue: { customer: async () => customer('par la fiche') },
      },
      {
        provide: CounterOrderEntrySource,
        useValue: { customer: async () => customer('par le comptoir') },
      },
    ],
  });
  return TestBed.inject(EventCustomersService);
}

describe('EventCustomersService', () => {
  it('lit la fiche du Commercial quand on y a droit : elle montre un compte en attente', async () => {
    const service = serviceWith(['b2b_companies:read', 'b2b_counter:read']);
    expect(await service.read('cmp_1')).toMatchObject({ id: 'cmp_1', displayName: 'par la fiche' });
  });

  it('lit le comptoir sinon', async () => {
    const service = serviceWith(['b2b_counter:read']);
    expect((await service.read('cmp_1'))?.displayName).toBe('par le comptoir');
  });
});
