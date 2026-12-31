import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { Router } from '@angular/router';
import type { ResupplyReceiptView } from '@lfd/backoffice-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { DeliveryZonesService } from '../../../b2b/reglages/delivery-zones.service';
import { PickupAddressesService } from '../../../b2b/reglages/pickup-addresses.service';
import { AdminCompaniesService } from '../../../comptes-clients/admin-companies.service';
import { CounterDeliveryNoteService } from '../../../comptoir/counter-delivery-note.service';
import { ResupplyReceiptsService } from '../../../comptoir/reassort-boutique-page/resupply-receipts.service';
import { HandoverQueueService } from '../../../handover-shop/handover-queue.service';
import { NotifyService } from '../../../notify.service';
import { AdminCatalogService } from '../../catalog.service';
import { OrderCutoffWaiversService } from '../../order-cutoff-waivers.service';
import { OrderDraftsService } from '../../order-drafts.service';
import { CommercialOrderEntrySource } from '../../order-entry-sources';
import { AdminOrdersService } from '../../orders.service';
import { SHELF_READ_TIMEOUT_MS } from '../bounded-read';
import { NouvelleCommandePage } from '../nouvelle-commande-page';

const pending = <T>(): Promise<T> => new Promise<T>(() => undefined);
const POINT = 'site_bakery';

/**
 * Régression : au comptoir, une réponse perdue laissait « Lecture du stock de
 * la vitrine… » sans fin, et la commande ne pouvait plus se valider.
 */
describe('NouvelleCommandePage — le stock de la vitrine sans réponse', () => {
  const read = vi.fn<(siteId: string, day: string) => Promise<ResupplyReceiptView>>();

  beforeEach(() => {
    vi.useFakeTimers();
    read.mockReset().mockImplementation(() => pending());
    TestBed.configureTestingModule({
      providers: [
        { provide: PermissionsStore, useValue: { can: () => true } },
        { provide: ResupplyReceiptsService, useValue: { read } },
        // Le client ne se lit jamais ici : seule la vitrine est éprouvée.
        {
          provide: CommercialOrderEntrySource,
          useValue: { customer: () => pending(), deliveryAvailability: () => pending() },
        },
        { provide: AdminOrdersService, useValue: { list: () => pending() } },
        {
          provide: AdminCatalogService,
          useValue: {
            list: () => pending(),
            habitsOf: () => pending(),
            shelfPricesOf: () => pending(),
          },
        },
        { provide: PickupAddressesService, useValue: { listFor: () => pending() } },
        { provide: OrderDraftsService, useValue: { find: () => pending() } },
        { provide: DeliveryZonesService, useValue: {} },
        { provide: AdminCompaniesService, useValue: {} },
        { provide: OrderCutoffWaiversService, useValue: {} },
        { provide: NotifyService, useValue: {} },
        { provide: FoldPanelHostService, useValue: {} },
        { provide: Router, useValue: {} },
        { provide: HandoverQueueService, useValue: {} },
        { provide: CounterDeliveryNoteService, useValue: {} },
      ],
    });
    TestBed.overrideComponent(NouvelleCommandePage, { set: { template: '', imports: [] } });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function atCounter(): ComponentFixture<NouvelleCommandePage> {
    const fixture = TestBed.createComponent(NouvelleCommandePage);
    fixture.componentRef.setInput('id', 'cmp_1');
    fixture.componentRef.setInput('point', POINT);
    fixture.componentInstance['draft'].entry.set('immediate');
    fixture.detectChanges();
    return fixture;
  }

  it('🔴 cesse de retenir la validation à l’échéance, et dit le stock illisible', async () => {
    const page = atCounter().componentInstance;
    expect(page['shelf'].issue()).toBe('Lecture du stock de la vitrine…');

    await vi.advanceTimersByTimeAsync(SHELF_READ_TIMEOUT_MS);

    expect(page['shelf'].issue()).toBeNull();
    expect(page['shelf'].unread()).toBe(true);
  });

  it('« Relire le stock » repart, et la réponse lève l’avis', async () => {
    const page = atCounter().componentInstance;
    await vi.advanceTimersByTimeAsync(SHELF_READ_TIMEOUT_MS);
    read.mockResolvedValue({
      siteId: POINT,
      serviceDay: '',
      receptions: [],
      unordered: { lines: [], updatedAt: null, updatedBy: null },
      stock: [],
      immediateWithoutStock: true,
    });

    page['shelf'].retry();
    await vi.advanceTimersByTimeAsync(0);

    expect(read).toHaveBeenCalledTimes(2);
    expect(page['shelf'].unread()).toBe(false);
    expect(page['shelf'].issue()).toBeNull();
  });
});
