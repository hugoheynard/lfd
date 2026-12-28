import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { permissions, settle } from '../__tests__/fixtures';
import { room } from '../__tests__/seating-fixtures';
import { SeatingApi } from '../data/seating-api';
import { VenueSpaces } from './venue-spaces';

async function render(...granted: StaffPermission[]) {
  const rooms = vi.fn(async () => [
    room(),
    room({ id: 'room_2', name: 'Ancienne', archived: true }),
  ]);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      permissions(...granted),
      { provide: SeatingApi, useValue: { rooms } },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(VenueSpaces);
  fixture.componentRef.setInput('venueId', 'v_1');
  await fixture.whenStable();
  await settle();
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, page: fixture.componentInstance, root, rooms, navigate };
}

describe('VenueSpaces', () => {
  it('montre les espaces en service du lieu, et mène à leur dessin', async () => {
    const { page, root, rooms, navigate } = await render('seating_plans:read');
    expect(rooms).toHaveBeenCalledExactlyOnceWith({ type: 'folie_event_venue', id: 'v_1' });
    expect(root.textContent).toContain('Folie Ground');
    expect(root.textContent).toContain('10 × 8 m');
    expect(root.textContent).not.toContain('Ancienne');
    const headers = [...root.querySelectorAll('thead th')].map((cell) => cell.textContent?.trim());
    expect(headers).toEqual(['Nom', 'Taille', 'Jauge', 'Mises en place']);
    expect(root.querySelector('tbody td:last-child')?.textContent?.trim()).toBe('1');
    await page.open(room());
    expect(navigate).toHaveBeenCalledWith(['/folie-event/lieux', 'v_1', 'salles', 'room_1']);
  });

  it('« Nouvel espace » demande le droit d’écrire', async () => {
    const reader = await render('seating_plans:read');
    expect(reader.root.querySelector('[data-create]')).toBeNull();
    TestBed.resetTestingModule();
    const writer = await render('seating_plans:read', 'seating_plans:write');
    expect(writer.root.querySelector('[data-create]')).not.toBeNull();
  });

  it('un échec de chargement ne se lit pas comme « aucun espace »', async () => {
    const { fixture, page, root, rooms } = await render('seating_plans:read');
    rooms.mockRejectedValueOnce(new Error('réseau'));
    await page.load();
    await fixture.whenStable();
    expect(root.textContent).toContain('Impossible de charger les espaces');
    expect(root.textContent).not.toContain('Aucun espace');
  });
});
