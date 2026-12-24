import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { FolieEventEventView, StaffPermission } from '@lfd/backoffice-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import {
  company,
  doorCounter,
  event,
  notifyDouble,
  permissions,
  session,
  settle,
  spaceChoice,
  venue,
} from '../__tests__/fixtures';
import { DoorService } from '../data/door.service';
import { EventCopyPanel } from '../event-copy-panel/event-copy-panel';
import { ProgrammeService } from '../data/programme.service';
import { SpacesService } from '../data/spaces.service';
import { TicketedEventsService } from '../data/ticketed-events.service';
import { TicketingService } from '../data/ticketing.service';
import { TicketedEventPage } from './ticketed-event-page';

const TICKETING = {
  seats: async () => ({ sessions: [], ticketTypes: [] }),
  guests: async () => ({ items: [], total: 0, offset: 0, limit: 20 }),
  offerReport: async () => ({
    offerQuota: null,
    offered: { count: 0, valueCents: 0 },
    cancelledCount: 0,
    byReason: [],
    byStaff: [],
  }),
};

async function render(
  held: FolieEventEventView,
  copied?: string,
  granted: readonly StaffPermission[] = [
    'folie_event_programme:read',
    'folie_event_programme:write',
  ],
  volet?: string,
) {
  const one = vi.fn(async (_id: string) => held);
  const choicesOf = vi.fn(async (_company: string) => ({ venues: [venue('v_1')], themes: [] }));
  const open = vi.fn(() => ({ closed: Promise.resolve(copied) }));
  const { notify, provider } = notifyDouble();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provider,
      permissions(...granted),
      { provide: TicketingService, useValue: TICKETING },
      {
        provide: DoorService,
        useValue: { counter: async () => doorCounter(), accesses: async () => [] },
      },
      { provide: TicketedEventsService, useValue: { one } },
      { provide: SpacesService, useValue: { of: async () => spaceChoice() } },
      {
        provide: ProgrammeService,
        useValue: { companies: async () => [company('le_1')], choicesOf },
      },
      { provide: FoldPanelHostService, useValue: { open } },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(TicketedEventPage);
  fixture.componentRef.setInput('id', 'ev_1');
  fixture.componentRef.setInput('volet', volet);
  await fixture.whenStable();
  await settle();
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, page: fixture.componentInstance, root, one, choicesOf, open, navigate, notify };
}

describe('TicketedEventPage', () => {
  it('s’ouvre sur l’événement et les choix de sa société', async () => {
    const { root, one, choicesOf } = await render(event());
    expect(one).toHaveBeenCalledWith('ev_1');
    expect(choicesOf).toHaveBeenCalledExactlyOnceWith('le_1');
    expect(root.querySelector('app-fe-event-state-card')).not.toBeNull();
  });

  it('revient à la liste, ou à la semaine d’où l’on vient', async () => {
    const { fixture, root } = await render(event());
    const back = () => root.querySelector('fold-back-link a')?.getAttribute('href');
    expect(back()).toBe('/folie-event/evenements');
    fixture.componentRef.setInput('semaine', '2027-01-04');
    await fixture.whenStable();
    expect(back()).toBe('/folie-event?semaine=2027-01-04');
  });

  it('mène à la page de vente, même sans le droit d’écrire', async () => {
    const { root } = await render(
      event(),
      undefined,
      ['folie_event_programme:read'],
      'billetterie',
    );
    expect(root.querySelector('[data-sale]')?.getAttribute('href')).toBe(
      '/folie-event/evenements/ev_1/vente',
    );
  });

  it('les inscrits ne s’affichent qu’avec leur droit, dans leur onglet', async () => {
    const without = await render(event(), undefined, undefined, 'inscrits');
    expect(without.root.querySelector('app-fe-event-guests-card')).toBeNull();
    TestBed.resetTestingModule();
    const granted = await render(
      event(),
      undefined,
      ['folie_event_programme:read', 'folie_event_guests:read'],
      'inscrits',
    );
    expect(granted.root.querySelector('app-fe-event-guests-card')).not.toBeNull();
    expect(granted.root.querySelector('app-fe-event-offers-card')).not.toBeNull();
  });

  it('un onglet se bâtit à l’ouverture, et reste : une saisie en cours ne se perd pas', async () => {
    const { fixture, root } = await render(event(), undefined, undefined, 'fiche');
    const details = root.querySelector('app-fe-event-details-card');
    expect(details).not.toBeNull();
    expect(root.querySelector('app-fe-event-seats-card')).toBeNull();
    fixture.componentRef.setInput('volet', 'billetterie');
    await fixture.whenStable();
    expect(root.querySelector('app-fe-event-seats-card')).not.toBeNull();
    expect(root.querySelector('app-fe-event-details-card')).toBe(details);
    expect(root.querySelector('[data-section="fiche"]')?.hasAttribute('hidden')).toBe(true);
  });

  it('changer d’onglet l’écrit dans l’adresse ; un onglet inconnu ouvre celui du moment', async () => {
    const { page, root, navigate } = await render(event(), undefined, undefined, 'zut');
    expect(root.querySelector('[data-section="organisation"]')?.hasAttribute('hidden')).toBe(false);
    await page.show('billetterie');
    expect(navigate).toHaveBeenCalledWith(['/folie-event/evenements', 'ev_1'], {
      queryParams: { volet: 'billetterie' },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  });

  it('la porte ne s’affiche qu’avec son droit, et pour un événement qui a des séances', async () => {
    const held = event({ sessions: [session('s_1')] });
    const without = await render(held);
    expect(without.root.querySelector('app-fe-event-door-card')).toBeNull();
    TestBed.resetTestingModule();
    const granted = await render(
      held,
      undefined,
      ['folie_event_programme:read', 'folie_event_door:read'],
      'porte',
    );
    expect(granted.root.querySelector('app-fe-event-door-card')).not.toBeNull();
  });

  it('le plan de table n’apparaît qu’avec son droit, et si l’événement en demande un', async () => {
    const held = event({ sessions: [session('s_1')], needsSeatingPlan: true });
    const without = await render(held);
    expect(without.root.querySelector('app-fe-event-seating-card')).toBeNull();
    TestBed.resetTestingModule();
    const granted = await render(
      held,
      undefined,
      ['folie_event_programme:read', 'seating_plans:read'],
      'tables',
    );
    expect(granted.root.querySelector('app-fe-event-seating-card')).not.toBeNull();
    TestBed.resetTestingModule();
    const unneeded = await render(
      { ...held, needsSeatingPlan: false },
      undefined,
      ['folie_event_programme:read', 'seating_plans:read'],
      'tables',
    );
    expect(unneeded.root.querySelector('app-fe-event-seating-card')).toBeNull();
  });

  it('relit l’événement quand une carte a enregistré ; un échec de relecture se dit', async () => {
    const { page, one, notify } = await render(event());
    one.mockClear();
    await page.refresh();
    expect(one).toHaveBeenCalledExactlyOnceWith('ev_1');
    one.mockRejectedValueOnce(new Error('réseau'));
    await page.refresh();
    expect(notify.error).toHaveBeenCalledOnce();
  });

  it('copier ouvre son panneau, et mène à la copie', async () => {
    const held = event();
    const { page, open, navigate } = await render(held, 'ev_copy');
    await page.copy(held);
    expect(open).toHaveBeenCalledExactlyOnceWith(EventCopyPanel, {
      data: { event: held, companies: [company('le_1')] },
    });
    expect(navigate).toHaveBeenCalledWith(['/folie-event/evenements', 'ev_copy']);
  });

  it('un échec de chargement montre l’état d’erreur', async () => {
    const { fixture, page, root, one } = await render(event());
    one.mockRejectedValueOnce(new Error('404'));
    await page.load();
    await fixture.whenStable();
    expect(root.textContent).toContain('Impossible d’ouvrir cet événement');
  });
});
