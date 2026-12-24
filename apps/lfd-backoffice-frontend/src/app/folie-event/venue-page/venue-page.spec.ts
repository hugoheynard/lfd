import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { company, notifyDouble, permissions, settle, venue } from '../__tests__/fixtures';
import { room } from '../__tests__/seating-fixtures';
import { ProgrammeService } from '../data/programme.service';
import { SeatingApi } from '../data/seating-api';
import { VenueCard } from '../venue-card/venue-card';
import { By } from '@angular/platform-browser';
import { VenuePage } from './venue-page';

const ALL: readonly StaffPermission[] = [
  'folie_event_programme:read',
  'folie_event_programme:write',
  'seating_plans:read',
];

async function render(id: string | undefined, granted = ALL, onglet?: string) {
  const api = {
    companies: async () => [company('le_1')],
    venue: vi.fn(async (_id: string) => venue('v_1')),
    correctVenue: vi.fn(async () => undefined),
    declareVenue: vi.fn(async () => ({ id: 'v_new' })),
  };
  const { provider } = notifyDouble();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provider,
      permissions(...granted),
      { provide: ProgrammeService, useValue: api },
      { provide: SeatingApi, useValue: { rooms: async () => [room()] } },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(VenuePage);
  fixture.componentRef.setInput('id', id);
  fixture.componentRef.setInput('onglet', onglet);
  const refresh = async () => {
    await fixture.whenStable();
    await settle();
    await fixture.whenStable();
  };
  await refresh();
  const root = fixture.nativeElement as HTMLElement;
  const card = fixture.debugElement.query(By.directive(VenueCard))?.componentInstance as VenueCard;
  return { fixture, page: fixture.componentInstance, root, api, navigate, card, refresh };
}

describe('VenuePage', () => {
  const labels = (root: HTMLElement) =>
    [...root.querySelectorAll('[role="tab"]')].map((tab) => tab.textContent?.trim());

  it('s’ouvre sur la fiche ; les espaces ont leur onglet, dans l’adresse', async () => {
    const { page, root, api, navigate } = await render('v_1');
    expect(api.venue).toHaveBeenCalledExactlyOnceWith('v_1');
    expect(labels(root)).toEqual(['Informations', 'Espaces', 'Danger']);
    expect(root.querySelector('app-fe-venue-spaces')).toBeNull();
    await page.showTab('espaces');
    expect(navigate).toHaveBeenCalledExactlyOnceWith([], {
      queryParams: { onglet: 'espaces' },
      replaceUrl: true,
    });
    TestBed.resetTestingModule();
    const spaces = await render('v_1', ALL, 'espaces');
    expect(spaces.root.textContent).toContain('Folie Ground');
    expect(spaces.root.querySelector<HTMLElement>('app-fe-venue-card')?.hidden).toBe(true);
  });

  it('sans les droits, ni espaces ni danger, même par l’adresse', async () => {
    const { root } = await render('v_1', ['folie_event_programme:read'], 'danger');
    expect(labels(root)).toEqual(['Informations']);
    expect(root.querySelector('app-fe-venue-danger')).toBeNull();
    expect(root.querySelector<HTMLElement>('app-fe-venue-card')?.hidden).toBe(false);
  });

  it('changer d’onglet ne perd pas une saisie en cours', async () => {
    const { fixture, page, card, refresh } = await render('v_1');
    card.set({ name: 'Les Arcs' });
    fixture.componentRef.setInput('onglet', 'espaces');
    await refresh();
    fixture.componentRef.setInput('onglet', undefined);
    await refresh();
    expect(card.draft().name).toBe('Les Arcs');
    expect(page.canLeave()).toBe(false);
  });

  it('un lieu enregistré se relit sur place', async () => {
    const { api, card, refresh, navigate } = await render('v_1');
    card.set({ name: 'Les Arcs' });
    await card.submit();
    await refresh();
    expect(api.venue).toHaveBeenCalledTimes(2);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('un lieu neuf mène à sa page une fois créé, sans être retenu', async () => {
    const { page, root, card, navigate, refresh } = await render(undefined);
    expect(root.querySelector('app-fe-venue-spaces')).toBeNull();
    card.set({
      name: 'Cave',
      line1: '2 rue',
      postalCode: '75002',
      city: 'Paris',
      maxAttendance: 80,
    });
    await card.submit();
    await refresh();
    expect(navigate).toHaveBeenCalledExactlyOnceWith(['/folie-event/lieux', 'v_new'], {
      replaceUrl: true,
    });
    expect(page.canLeave()).toBe(true);
  });

  it('une saisie non enregistrée retient la sortie une fois', async () => {
    const { page, root, card, refresh } = await render('v_1');
    expect(page.canLeave()).toBe(true);
    card.set({ name: 'Les Arcs' });
    expect(page.canLeave()).toBe(false);
    await refresh();
    expect(root.querySelector('[data-leave-warned]')).not.toBeNull();
    expect(page.canLeave()).toBe(true);
  });

  it('un lieu illisible ne se lit pas comme un lieu neuf', async () => {
    const { page, root, api, refresh } = await render('v_1');
    api.venue.mockRejectedValueOnce(new Error('réseau'));
    await page.load();
    await refresh();
    expect(root.textContent).toContain('Impossible d’ouvrir ce lieu');
    expect(root.querySelector('app-fe-venue-card')).toBeNull();
  });
});
