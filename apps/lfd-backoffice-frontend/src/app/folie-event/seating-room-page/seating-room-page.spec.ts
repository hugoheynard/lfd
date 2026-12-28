import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import { RoomEditor } from '@lfd/seating-ui';
import { describe, expect, it, vi } from 'vitest';

import { notifyDouble, permissions, refusal, settle } from '../__tests__/fixtures';
import { room, setup } from '../__tests__/seating-fixtures';
import { SeatingApi } from '../data/seating-api';
import { SeatingRoomPage } from './seating-room-page';

const WRITE: readonly StaffPermission[] = ['seating_plans:read', 'seating_plans:write'];
const DRAWING = {
  name: 'Orangerie',
  maxAttendance: 90,
  widthCm: 1000,
  lengthCm: 800,
  doors: [],
  partitions: [],
  blocks: [],
};

async function render(roomId: string | undefined, granted = WRITE, held = room()) {
  const api = {
    room: vi.fn(async (_id: string) => held),
    setups: vi.fn(async () => [setup()]),
    moveSetup: vi.fn(async () => undefined),
    drawRoom: vi.fn(async () => ({ id: 'room_9' })),
    correctRoom: vi.fn(async () => undefined),
    moveRoom: vi.fn(async () => undefined),
  };
  const { provider } = notifyDouble();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provider,
      permissions(...granted),
      { provide: SeatingApi, useValue: api },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(SeatingRoomPage);
  fixture.componentRef.setInput('id', 'v_1');
  if (roomId !== undefined) {
    fixture.componentRef.setInput('roomId', roomId);
  }
  await fixture.whenStable();
  await settle();
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, page: fixture.componentInstance, root, api, navigate };
}

describe('SeatingRoomPage', () => {
  it('une salle neuve se crée sur le lieu, puis s’ouvre à son adresse', async () => {
    const { page, api, navigate } = await render(undefined);
    expect(api.room).not.toHaveBeenCalled();
    await page.save(DRAWING);
    expect(api.drawRoom).toHaveBeenCalledExactlyOnceWith({
      place: { type: 'folie_event_venue', id: 'v_1' },
      ...DRAWING,
    });
    expect(navigate).toHaveBeenCalledWith(['/folie-event/lieux', 'v_1', 'salles', 'room_9'], {
      replaceUrl: true,
    });
  });

  it('corriger porte la version vue ; un refus se lit, et la salle est relue', async () => {
    const { fixture, page, root, api } = await render('room_1');
    api.correctRoom.mockRejectedValueOnce(refusal('Cet espace a changé.'));
    api.room.mockClear();
    await page.save(DRAWING);
    await fixture.whenStable();
    expect(api.correctRoom).toHaveBeenCalledWith('room_1', { ...DRAWING, version: 3 });
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('Cet espace a changé.');
    expect(api.room).toHaveBeenCalledExactlyOnceWith('room_1');
  });

  it('un dessin non enregistré retient la sortie une fois, et l’onglet', async () => {
    const { fixture, page, root } = await render('room_1');
    const closing = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(page.canLeave()).toBe(true);
    expect(closing()).toBe(false);
    const editor = fixture.debugElement.query(By.directive(RoomEditor))
      .componentInstance as RoomEditor;
    editor.set({ name: 'Autre nom' });
    expect(closing()).toBe(true);
    expect(page.canLeave()).toBe(false);
    await fixture.whenStable();
    expect(root.querySelector('[data-leave-warned]')).not.toBeNull();
    expect(page.canLeave()).toBe(true);
    // Un dessin repris redemande.
    editor.set({ name: 'Encore un autre' });
    expect(page.canLeave()).toBe(false);
  });

  /** Régression : un clic sur le retour partait deux fois, et la seconde passait la garde. */
  it('le lien de retour ne demande qu’une sortie par clic', async () => {
    const { root } = await render('room_1');
    const leave = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    root.querySelector<HTMLAnchorElement>('fold-back-link a')?.click();
    expect(leave).toHaveBeenCalledOnce();
  });

  it('une salle neuve se quitte sans question tant qu’elle est vide, et une fois créée', async () => {
    const { fixture, page } = await render(undefined);
    expect(page.canLeave()).toBe(true);
    const editor = fixture.debugElement.query(By.directive(RoomEditor))
      .componentInstance as RoomEditor;
    editor.set({ name: 'Orangerie' });
    await page.save(DRAWING);
    expect(page.canLeave()).toBe(true);
  });

  it('un espace neuf n’a pas encore d’onglets', async () => {
    const { root } = await render(undefined);
    expect(root.querySelector('fold-tabs')).toBeNull();
  });

  it('changer d’onglet garde le dessin en cours, que ⌘Z ne touche plus', async () => {
    const { fixture, page, root, navigate } = await render('room_1');
    const editor = fixture.debugElement.query(By.directive(RoomEditor))
      .componentInstance as RoomEditor;
    editor.set({ name: 'Autre nom' });
    await page.showTab('mises-en-place');
    expect(navigate).toHaveBeenCalledWith([], {
      queryParams: { onglet: 'mises-en-place' },
      replaceUrl: true,
    });
    fixture.componentRef.setInput('onglet', 'mises-en-place');
    await fixture.whenStable();
    expect(root.querySelector('app-fe-seating-setups')).not.toBeNull();
    expect(root.querySelector('lfd-room-editor')?.hasAttribute('hidden')).toBe(true);
    expect(root.querySelector('fold-danger-zone')).toBeNull();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', metaKey: true }));
    expect(editor.draft().name).toBe('Autre nom');
    expect(page.canLeave()).toBe(false);
    fixture.componentRef.setInput('onglet', undefined);
    await fixture.whenStable();
    expect(editor.draft().name).toBe('Autre nom');
    expect(root.querySelector('lfd-room-editor')?.hasAttribute('hidden')).toBe(false);
  });

  it('archiver une mise en place relit l’espace, qui la montrait', async () => {
    const { fixture, root, api } = await render('room_1');
    fixture.componentRef.setInput('onglet', 'mises-en-place');
    await fixture.whenStable();
    await settle();
    await fixture.whenStable();
    api.room.mockClear();
    root.querySelector<HTMLElement>('[data-archive]')?.click();
    await settle();
    expect(api.moveSetup).toHaveBeenCalledExactlyOnceWith('setup_1', 'archive', 5);
    expect(api.room).toHaveBeenCalledExactlyOnceWith('room_1');
  });

  it('en lecture seule, ni enregistrer ni archiver', async () => {
    const { root } = await render('room_1', ['seating_plans:read']);
    expect(root.querySelector('[data-save]')).toBeNull();
    expect(root.querySelector('fold-danger-zone')).toBeNull();
  });

  it('archivée, elle se lit et se remet en service', async () => {
    const { page, root, api } = await render('room_1', WRITE, room({ archived: true }));
    expect(root.querySelector('[data-save]')).toBeNull();
    expect(root.querySelector('[data-restore]')).not.toBeNull();
    await page.move('restore');
    expect(api.moveRoom).toHaveBeenCalledExactlyOnceWith('room_1', 'restore', 3);
  });
});
