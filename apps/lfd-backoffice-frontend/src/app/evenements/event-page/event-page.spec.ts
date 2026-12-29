import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import type {
  EventDetailView,
  EventOrderView,
  ReviseEventPayload,
  StaffPermission,
} from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { EventSuppliersService } from '../event-suppliers.service';
import { EventsService } from '../events.service';
import { FunctionSheetsCard } from '../function-sheets-card/function-sheets-card';
import { EventPage } from './event-page';

const EVENT: EventDetailView = {
  id: 'evt_1',
  name: 'Mariage Durand',
  date: '2026-12-12',
  endDate: '2026-12-12',
  applications: ['lafoliecoffee'],
  archivedAt: null,
  functionSheets: [],
  orderTerms: null,
  contact: null,
  orders: [],
  kind: 'customer',
  organizer: { id: 'lfc', name: 'LFC' },
  quote: null,
};

async function render(
  event: EventDetailView,
  granted: readonly StaffPermission[] = ['events:read', 'events:write'],
  onglet = 'evenement',
) {
  const revised: ReviseEventPayload[] = [];
  const archived: string[] = [];
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: PermissionsStore, useValue: { can: (p: StaffPermission) => granted.includes(p) } },
      {
        provide: NotifyService,
        useValue: { success: () => {}, error: () => {}, refused: () => {} },
      },
      {
        provide: EventsService,
        useValue: {
          detail: async () => event,
          archive: async (id: string) => {
            archived.push(id);
          },
          revise: async (_id: string, payload: ReviseEventPayload) => {
            revised.push(payload);
          },
        } satisfies Pick<EventsService, 'detail' | 'revise' | 'archive'>,
      },
      {
        provide: EventSuppliersService,
        useValue: {
          list: async () => [
            { id: 'lfc', name: 'LFC', kind: 'workshop', account: null, archivedAt: null },
            { id: 'cui', name: 'Cuisine', kind: 'external', account: null, archivedAt: null },
          ],
        } satisfies Pick<EventSuppliersService, 'list'>,
      },
    ],
  });
  const fixture = TestBed.createComponent(EventPage);
  fixture.componentRef.setInput('id', event.id);
  fixture.componentRef.setInput('onglet', onglet);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return {
    fixture,
    root: fixture.nativeElement as HTMLElement,
    page: fixture.componentInstance,
    revised,
    archived,
  };
}

function tabNames(root: HTMLElement): string[] {
  return [...root.querySelectorAll('[role="tab"]')].map((tab) => tab.textContent.trim());
}

async function openTab(rendered: Awaited<ReturnType<typeof render>>, name: string): Promise<void> {
  const tab = [...rendered.root.querySelectorAll<HTMLElement>('[role="tab"]')].find(
    (entry) => entry.textContent.trim() === name,
  );
  tab?.click();
  await rendered.fixture.whenStable();
  rendered.fixture.detectChanges();
}

function visiblePanel(root: HTMLElement): HTMLElement | null {
  return root.querySelector<HTMLElement>('[role="tabpanel"]:not([hidden])');
}

describe('EventPage', () => {
  it('range l’événement en cinq étapes, l’archivage à part, en dernier', async () => {
    const rendered = await render(EVENT);
    expect(tabNames(rendered.root)).toEqual([
      '1. Événement',
      '2. Client et conditions',
      '3. Commandes',
      '4. Fiches de fonction',
      '5. Devis et facturation',
      'Zone de danger',
    ]);
    expect(visiblePanel(rendered.root)?.querySelector('[data-event-save]')).not.toBeNull();
    await openTab(rendered, 'Zone de danger');
    expect(visiblePanel(rendered.root)?.querySelector('[data-event-archive]')).not.toBeNull();
  });

  it('ouvre l’onglet que dit l’adresse, et l’y écrit', async () => {
    const rendered = await render(EVENT);
    rendered.fixture.componentRef.setInput('onglet', 'fiches');
    rendered.fixture.detectChanges();
    expect(visiblePanel(rendered.root)?.querySelector('app-function-sheets-card')).not.toBeNull();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await openTab(rendered, '2. Client et conditions');
    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ queryParams: { onglet: 'client' } }),
    );
  });

  it('sans zone de danger pour qui n’écrit pas, ni sur un événement archivé', async () => {
    expect(tabNames((await render(EVENT, ['events:read'])).root)).not.toContain('Zone de danger');
    const archived = { ...EVENT, archivedAt: '2026-11-20T10:00:00.000Z' };
    expect(tabNames((await render(archived)).root)).not.toContain('Zone de danger');
  });

  it('garde le nom en cours de saisie d’un onglet à l’autre, et quand une fiche est déposée', async () => {
    const rendered = await render(EVENT);
    rendered.page.draftName.set('Mariage Dupont');
    await openTab(rendered, '4. Fiches de fonction');
    rendered.fixture.debugElement
      .query(By.directive(FunctionSheetsCard))
      .triggerEventHandler('changed');
    await rendered.fixture.whenStable();
    await openTab(rendered, '1. Événement');
    expect(rendered.page.draftName()).toBe('Mariage Dupont');
  });

  it('sans compte, le client ouvre les commandes et l’étape devis dit qui facture', async () => {
    const guest = { name: 'Mme Roy', phone: null, email: null };
    const rendered = await render({ ...EVENT, contact: guest }, undefined, 'devis');
    expect(rendered.root.querySelector('[data-progress]')?.textContent).toContain(
      'facturé hors de l’application',
    );
    expect(visiblePanel(rendered.root)?.querySelector('[data-billed-outside]')).not.toBeNull();
    await openTab(rendered, '3. Commandes');
    expect(visiblePanel(rendered.root)?.querySelector('[data-order-add]')).not.toBeNull();
  });

  it('garde le bloc client monté quand on le quitte, et ne le monte qu’à l’ouverture', async () => {
    const rendered = await render(EVENT);
    expect(rendered.root.querySelector('app-event-client-card')).toBeNull();
    await openTab(rendered, '2. Client et conditions');
    const card = rendered.root.querySelector('app-event-client-card');
    expect(card).not.toBeNull();
    await openTab(rendered, '1. Événement');
    expect(rendered.root.querySelector('app-event-client-card')).toBe(card);
  });

  it('lit comme « rien d’enregistré » un serveur qui n’envoie pas encore le bloc', async () => {
    const {
      orderTerms: _terms,
      contact: _contact,
      orders: _orders,
      endDate: _end,
      kind: _kind,
      organizer: _organizer,
      quote: _quote,
      ...older
    } = EVENT;
    const rendered = await render(older as EventDetailView);
    await openTab(rendered, '2. Client et conditions');
    expect(rendered.root.textContent).toContain('Aucun client enregistré');
    expect(rendered.root.textContent).toContain('Aucune commande');
    expect(rendered.page.draftEndDate()).toBe('2026-12-12');
  });

  it('montre le nom, la date et les fiches, et n’enregistre rien tant que rien ne change', async () => {
    const { root } = await render(EVENT);
    expect(root.textContent).toContain('Mariage Durand');
    expect(root.textContent).toContain('Fiches de fonction');
    const save = root.querySelector<HTMLButtonElement>('[data-event-save]');
    expect(save?.disabled).toBe(true);
  });

  it('n’envoie que ce qui a changé', async () => {
    const { fixture, root, page, revised } = await render(EVENT);
    page.draftEndDate.set('2026-12-13');
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('[data-event-save]')?.click();
    await fixture.whenStable();
    expect(revised).toEqual([{ endDate: '2026-12-13' }]);
  });

  it('s’ouvre sur la première étape à remplir, et y reste après un enregistrement', async () => {
    const rendered = await render(EVENT, undefined, '');
    expect(rendered.root.querySelector('[data-progress]')?.textContent).toContain('Étape 2 sur 5');
    const fresh = await render({ ...EVENT, kind: null }, undefined, '');
    expect(fresh.root.querySelector('[data-progress]')?.textContent).toContain(
      'Étape 1 sur 5 · à remplir',
    );
  });

  it('mène d’une étape à l’autre, sans suite après la dernière', async () => {
    const rendered = await render(EVENT);
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    expect(rendered.root.querySelector('[data-previous]')).toBeNull();
    for (let step = 2; step <= 5; step += 1) {
      rendered.root.querySelector<HTMLElement>('[data-next]')?.click();
      await rendered.fixture.whenStable();
      rendered.fixture.detectChanges();
      expect(rendered.root.querySelector('[data-progress]')?.textContent).toContain(
        `Étape ${String(step)} sur 5`,
      );
    }
    expect(rendered.root.querySelector('[data-next]')).toBeNull();
    expect(rendered.root.querySelector('[data-previous]')?.textContent).toContain('Fiches');
  });

  it('enregistre le type, interne ou pour un client', async () => {
    const { fixture, root, page, revised } = await render({ ...EVENT, kind: null });
    expect(root.querySelector<HTMLButtonElement>('[data-event-save]')?.disabled).toBe(true);
    page.draftKind.set('internal');
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('[data-event-save]')?.click();
    await fixture.whenStable();
    expect(revised).toEqual([{ kind: 'internal' }]);
  });

  it('enregistre l’organisateur seul, et le retire', async () => {
    const { fixture, root, page, revised } = await render(EVENT);
    for (const organizer of ['cui', null]) {
      page.draftOrganizer.set(organizer);
      fixture.detectChanges();
      root.querySelector<HTMLButtonElement>('[data-event-save]')?.click();
      await fixture.whenStable();
      fixture.detectChanges();
    }
    expect(revised).toEqual([{ organizerId: 'cui' }, { organizerId: null }]);
  });

  it('un événement d’avant, sans organisateur, s’ouvre sur l’étape 1 et garde ses autres étapes', async () => {
    const guest = { name: 'Mme Roy', phone: null, email: null };
    const rendered = await render({ ...EVENT, organizer: null, contact: guest }, undefined, '');
    expect(rendered.root.querySelector('[data-progress]')?.textContent).toContain(
      'Étape 1 sur 5 · à remplir',
    );
    await openTab(rendered, '3. Commandes');
    expect(visiblePanel(rendered.root)?.querySelector('[data-order-add]')).not.toBeNull();
  });

  it('changer le premier jour garde la durée', async () => {
    const { page } = await render({ ...EVENT, endDate: '2026-12-14' });
    page.chooseStart('2026-12-30');
    expect(page.draftEndDate()).toBe('2027-01-01');
  });

  it('n’enregistre pas un dernier jour avant le premier', async () => {
    const { fixture, root, page } = await render(EVENT);
    page.draftEndDate.set('2026-12-11');
    fixture.detectChanges();
    expect(root.querySelector('[data-reversed]')).not.toBeNull();
    expect(root.querySelector<HTMLButtonElement>('[data-event-save]')?.disabled).toBe(true);
  });

  it('un événement archivé ne se modifie plus', async () => {
    const { root } = await render({ ...EVENT, archivedAt: '2026-11-20T10:00:00.000Z' });
    expect(root.querySelector('[data-archived]')).not.toBeNull();
    expect(root.querySelector('[data-event-save]')).toBeNull();
  });

  it('sans le droit d’écrire, rien ne s’enregistre', async () => {
    const { root } = await render(EVENT, ['events:read']);
    expect(root.querySelector('[data-event-save]')).toBeNull();
  });

  it('archive puis revient à la table', async () => {
    const { page, archived } = await render(EVENT);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await page.archive();
    expect(archived).toEqual(['evt_1']);
    expect(navigate).toHaveBeenCalledWith(['/evenements']);
  });

  it('une commande en cours à l’atelier retient l’archivage, et le dit avant', async () => {
    const order: EventOrderView = {
      id: 'ord_1',
      name: 'Buffet',
      day: '2026-12-12',
      time: '17:30',
      fulfillment: { method: 'pickup', pickupAddressId: 'labo', pickupName: 'Labo' },
      lines: [],
      linesRevision: 0,
      purchaseOrders: [],
      supplyOrder: {
        orderId: 'o1',
        orderNumber: 'ORD-0042',
        state: 'open',
        day: '2026-12-12',
        purchaseOrderId: 'bon_1',
        purchaseOrderVersion: 1,
      },
    };
    const held = await render({ ...EVENT, orders: [order] }, undefined, 'danger');
    expect(held.root.querySelector('[data-archive-held]')?.textContent).toContain(
      'ORD-0042 (Buffet)',
    );
    expect(held.root.querySelector('[data-event-archive]')).toBeNull();
    expect(held.root.querySelector('[data-supply-running]')).not.toBeNull();
  });
});
