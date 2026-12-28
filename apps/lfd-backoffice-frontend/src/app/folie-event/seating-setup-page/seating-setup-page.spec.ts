import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import { SetupEditor } from '@lfd/seating-ui';
import { describe, expect, it, vi } from 'vitest';

import { notifyDouble, permissions, refusal, settle } from '../__tests__/fixtures';
import { layout, room, roomSetup, setup, tableModel } from '../__tests__/seating-fixtures';
import { SeatingApi } from '../data/seating-api';
import { SeatingSetupPage } from './seating-setup-page';

const WRITE: readonly StaffPermission[] = ['seating_plans:read', 'seating_plans:write'];
const DRAWING = { name: 'Cabaret', tables: [layout(1)] };

interface Asked {
  readonly setupId?: string;
  readonly copie?: string;
}

async function render(asked: Asked, { granted = WRITE, held = setup(), space = room() } = {}) {
  const api = {
    room: vi.fn(async (_id: string) => space),
    setup: vi.fn(async (_id: string) => held),
    tableModels: vi.fn(async () => [tableModel(), tableModel({ id: 'old', archived: true })]),
    drawSetup: vi.fn(async () => ({ id: 'setup_9' })),
    correctSetup: vi.fn(async () => undefined),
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
  const fixture = TestBed.createComponent(SeatingSetupPage);
  fixture.componentRef.setInput('id', 'v_1');
  fixture.componentRef.setInput('roomId', 'room_1');
  for (const [name, value] of Object.entries(asked)) {
    fixture.componentRef.setInput(name, value);
  }
  await fixture.whenStable();
  await settle();
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const editor = () =>
    fixture.debugElement.query(By.directive(SetupEditor)).componentInstance as SetupEditor;
  return { fixture, page: fixture.componentInstance, root, api, navigate, editor };
}

describe('SeatingSetupPage', () => {
  it('une neuve se crée dans son espace, puis s’ouvre à son adresse', async () => {
    const { page, root, api, navigate } = await render({});
    expect(api.setup).not.toHaveBeenCalled();
    expect(root.querySelector('[data-element="model_1"]')).not.toBeNull();
    expect(root.querySelector('[data-element="old"]')).toBeNull();
    await page.save(DRAWING);
    expect(api.drawSetup).toHaveBeenCalledExactlyOnceWith('room_1', DRAWING);
    expect(navigate).toHaveBeenCalledWith(
      ['/folie-event/lieux', 'v_1', 'salles', 'room_1', 'mises-en-place', 'setup_9'],
      { replaceUrl: true },
    );
    expect(page.canLeave()).toBe(true);
  });

  it('d’une copie, elle prend les tables et un nom libre', async () => {
    const setups = [roomSetup(), roomSetup({ id: 'setup_2', name: 'Dîner assis (copie)' })];
    const { api, editor } = await render({ copie: 'setup_1' }, { space: room({ setups }) });
    expect(api.setup).toHaveBeenCalledExactlyOnceWith('setup_1');
    expect(editor().draft().name).toBe('Dîner assis (copie 2)');
    expect(editor().draft().tables).toHaveLength(1);
    expect(editor().canSave()).toBe(true);
  });

  it('corriger porte la version vue ; un refus se lit, l’espace et elle sont relus', async () => {
    const { fixture, page, root, api } = await render({ setupId: 'setup_1' });
    api.correctSetup.mockRejectedValueOnce(refusal('La table 1 est hors de l’espace.'));
    api.room.mockClear();
    api.setup.mockClear();
    await page.save(DRAWING);
    await fixture.whenStable();
    expect(api.correctSetup).toHaveBeenCalledWith('setup_1', { ...DRAWING, version: 5 });
    expect(root.querySelector('[data-refusal]')?.textContent).toContain(
      'La table 1 est hors de l’espace.',
    );
    expect(api.room).toHaveBeenCalledExactlyOnceWith('room_1');
    expect(api.setup).toHaveBeenCalledExactlyOnceWith('setup_1');
  });

  it('un dessin non enregistré retient la sortie une fois, et l’onglet du navigateur', async () => {
    const { fixture, page, root, editor } = await render({ setupId: 'setup_1' });
    const closing = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(page.canLeave()).toBe(true);
    expect(closing()).toBe(false);
    editor().set({ name: 'Autre nom' });
    expect(closing()).toBe(true);
    expect(page.canLeave()).toBe(false);
    await fixture.whenStable();
    expect(root.querySelector('[data-leave-warned]')).not.toBeNull();
    expect(page.canLeave()).toBe(true);
    editor().set({ name: 'Encore un autre' });
    expect(page.canLeave()).toBe(false);
  });

  it('archivée, elle se corrige encore ; dans un espace archivé, elle se lit', async () => {
    const archived = await render({ setupId: 'setup_1' }, { held: setup({ archived: true }) });
    expect(archived.root.querySelector('[data-archived]')).not.toBeNull();
    expect(archived.root.querySelector('[data-save]')).not.toBeNull();
    TestBed.resetTestingModule();
    const closed = await render({ setupId: 'setup_1' }, { space: room({ archived: true }) });
    expect(closed.root.querySelector('[data-room-archived]')).not.toBeNull();
    expect(closed.root.querySelector('[data-save]')).toBeNull();
  });

  it('en lecture seule, elle se lit', async () => {
    const { root, api } = await render({ setupId: 'setup_1' }, { granted: ['seating_plans:read'] });
    expect(root.querySelector('[data-table="1"]')).not.toBeNull();
    expect(root.querySelector('[data-save]')).toBeNull();
    expect(api.tableModels).not.toHaveBeenCalled();
  });

  it('une mise en place d’un autre espace ne s’ouvre pas ici', async () => {
    const { root } = await render({ setupId: 'setup_1' }, { held: setup({ roomId: 'room_2' }) });
    expect(root.textContent).toContain('Impossible d’ouvrir cette mise en place');
    expect(root.querySelector('lfd-setup-editor')).toBeNull();
  });

  /** Régression : un clic sur le retour partait deux fois, et la seconde passait la garde. */
  it('le lien de retour ne demande qu’une sortie par clic', async () => {
    const { root } = await render({ setupId: 'setup_1' });
    const leave = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    root.querySelector<HTMLAnchorElement>('fold-back-link a')?.click();
    expect(leave).toHaveBeenCalledOnce();
  });
});
