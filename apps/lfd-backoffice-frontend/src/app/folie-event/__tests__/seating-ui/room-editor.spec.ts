import { TestBed } from '@angular/core/testing';
import { RoomEditor } from '@lfd/seating-ui';
import { describe, expect, it, vi } from 'vitest';

import { layout, room } from '../seating-fixtures';

async function render(held: ReturnType<typeof room> | null) {
  const fixture = TestBed.createComponent(RoomEditor);
  fixture.componentRef.setInput('room', held);
  fixture.componentRef.setInput('editable', true);
  const saved = vi.fn();
  fixture.componentInstance.saved.subscribe(saved);
  await fixture.whenStable();
  return { fixture, editor: fixture.componentInstance, saved };
}

describe('RoomEditor', () => {
  it('rend la salle entière, en centimètres et sans clé d’écran', async () => {
    const { editor, saved } = await render(null);
    expect(editor.canSave()).toBe(false);
    expect(editor.dirty()).toBe(false);
    editor.set({ name: ' Orangerie ', maxAttendance: 90, width: 12.5, length: 8 });
    editor.add(layout(1));
    editor.save();
    expect(saved).toHaveBeenCalledExactlyOnceWith({
      name: 'Orangerie',
      maxAttendance: 90,
      widthCm: 1250,
      lengthCm: 800,
      doors: [],
      partitions: [],
      blocks: [],
      tables: [layout(1)],
    });
  });

  it('ne s’enregistre que modifiée, sans deux tables au même numéro', async () => {
    const { editor } = await render(room());
    expect(editor.canSave()).toBe(false);
    editor.add(layout(1));
    expect(editor.canSave()).toBe(false);
    editor.change({ key: 'new-1', layout: layout(2) });
    expect(editor.canSave()).toBe(true);
    editor.remove('new-1');
    expect(editor.canSave()).toBe(false);
  });

  it('une relecture identique garde le dessin en cours ; une salle changée ailleurs le remplace', async () => {
    const { fixture, editor } = await render(room());
    editor.set({ name: 'Autre nom' });
    fixture.componentRef.setInput('room', room());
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
    editor.set({
      doors: [{ name: '', wall: 'top', atCm: 500, widthCm: 90, flipped: false, emergency: false }],
    });
    editor.add(layout(2));
    press(false);
    expect(editor.draft().tables).toHaveLength(1);
    expect(editor.draft().doors).toHaveLength(1);
    press(false);
    expect(editor.dirty()).toBe(false);
    expect(editor.canUndo()).toBe(false);
    press(true);
    press(true);
    expect(editor.draft().tables).toHaveLength(2);
    expect(editor.canRedo()).toBe(false);
  });
});
