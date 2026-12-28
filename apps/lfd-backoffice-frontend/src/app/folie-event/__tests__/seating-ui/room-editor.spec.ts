import { TestBed } from '@angular/core/testing';
import type { SeatingDoor, SeatingRoomSetupView } from '@lfd/backoffice-contracts';
import { RoomEditor } from '@lfd/seating-ui';
import { describe, expect, it, vi } from 'vitest';

import { layout, room, roomSetup } from '../seating-fixtures';

const DOOR: SeatingDoor = {
  name: '',
  wall: 'top',
  atCm: 500,
  widthCm: 90,
  flipped: false,
  emergency: false,
};

async function render(
  held: ReturnType<typeof room> | null,
  setups: readonly SeatingRoomSetupView[] = held?.setups ?? [],
) {
  const fixture = TestBed.createComponent(RoomEditor);
  fixture.componentRef.setInput('room', held);
  fixture.componentRef.setInput('setups', setups);
  fixture.componentRef.setInput('editable', true);
  const saved = vi.fn();
  fixture.componentInstance.saved.subscribe(saved);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, editor: fixture.componentInstance, saved, root };
}

describe('RoomEditor', () => {
  it('rend la structure seule, en centimètres', async () => {
    const { editor, saved } = await render(null);
    expect(editor.canSave()).toBe(false);
    expect(editor.dirty()).toBe(false);
    editor.set({ name: ' Orangerie ', maxAttendance: 90, width: 12.5, length: 8 });
    editor.set({ doors: [{ ...DOOR, name: ' Entrée ' }] });
    editor.save();
    expect(saved).toHaveBeenCalledExactlyOnceWith({
      name: 'Orangerie',
      maxAttendance: 90,
      widthCm: 1250,
      lengthCm: 800,
      doors: [{ ...DOOR, name: 'Entrée' }],
      partitions: [],
      blocks: [],
    });
  });

  it('ne s’enregistre que modifiée, avec un nom et une taille', async () => {
    const { editor } = await render(room());
    expect(editor.canSave()).toBe(false);
    editor.set({ width: null });
    expect(editor.dirty()).toBe(true);
    expect(editor.canSave()).toBe(false);
    editor.set({ width: 12 });
    expect(editor.canSave()).toBe(true);
    editor.set({ width: 10 });
    expect(editor.dirty()).toBe(false);
  });

  it('une relecture identique garde le dessin en cours ; une salle changée ailleurs le remplace', async () => {
    const { fixture, editor } = await render(room());
    editor.set({ name: 'Autre nom' });
    // Une mise en place archivée entre-temps ne change pas la structure.
    fixture.componentRef.setInput('room', room({ setups: [] }));
    fixture.componentRef.setInput('setups', []);
    await fixture.whenStable();
    expect(editor.draft().name).toBe('Autre nom');
    fixture.componentRef.setInput('room', room({ name: 'Renommée ailleurs', version: 4 }));
    await fixture.whenStable();
    expect(editor.draft().name).toBe('Renommée ailleurs');
  });

  it('⌘Z annule, ⇧⌘Z rétablit ; revenu au départ, rien à enregistrer', async () => {
    const { editor } = await render(room());
    const press = (shiftKey: boolean) =>
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', metaKey: true, shiftKey }));
    editor.set({ doors: [DOOR] });
    editor.set({ doors: [DOOR, { ...DOOR, atCm: 200 }] });
    press(false);
    expect(editor.draft().doors).toHaveLength(1);
    press(false);
    expect(editor.dirty()).toBe(false);
    expect(editor.canUndo()).toBe(false);
    press(true);
    press(true);
    expect(editor.draft().doors).toHaveLength(2);
    expect(editor.canRedo()).toBe(false);
  });

  it('un nom tapé s’annule d’un coup ; dans un champ, ⌘Z reste au champ', async () => {
    const { editor, root } = await render(room());
    editor.set({ name: 'F' });
    editor.set({ name: 'Fo' });
    root
      .querySelector('input')
      ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', metaKey: true, bubbles: true }));
    expect(editor.draft().name).toBe('Fo');
    editor.undo();
    expect(editor.draft().name).toBe('Folie Ground');
  });

  it('aucune table à poser ; une mise en place se voit au travers, sans se toucher', async () => {
    const { fixture, editor, root } = await render(room());
    expect(root.querySelector('[data-element="round"]')).toBeNull();
    expect(root.querySelector('[data-element="door"]')).not.toBeNull();
    expect(root.querySelector('[data-seen-with]')).not.toBeNull();
    expect(root.querySelector('[data-shadow]')).toBeNull();
    editor.shownId.set('setup_1');
    await fixture.whenStable();
    expect(root.querySelector('[data-shadow="1"]')?.getAttribute('aria-hidden')).toBe('true');
    expect(root.querySelector('[data-table]')).toBeNull();
  });

  it('sans mise en place, rien à voir avec', async () => {
    const { root } = await render(room({ setups: [] }));
    expect(root.querySelector('[data-seen-with]')).toBeNull();
  });

  it('alerte pour TOUTES les mises en place, sous leur nom, même celle qu’on ne voit pas', async () => {
    const exit = { ...DOOR, wall: 'left' as const, atCm: 200, widthCm: 140, emergency: true };
    const { fixture, editor, root } = await render(room(), [
      roomSetup({ tables: [layout(1, { xCm: 500, yCm: 400 })] }),
      roomSetup({ id: 'setup_2', name: 'Cabaret', tables: [layout(7, { xCm: 900 })] }),
      roomSetup({ id: 'setup_3', name: 'Banquet', tables: [layout(3)] }),
    ]);
    const said = async () => {
      await fixture.whenStable();
      return [...root.querySelectorAll('[data-warning]')].map((one) => one.textContent?.trim());
    };
    expect(await said()).toEqual([]);
    editor.set({ width: 9, doors: [exit] });
    const [first, ...others] = await said();
    expect(first).toContain('Banquet : Sortie de secours 1 doit rester libre');
    expect(others).toEqual(['Cabaret : La table 7 dépasse de l’espace.']);
  });
});
