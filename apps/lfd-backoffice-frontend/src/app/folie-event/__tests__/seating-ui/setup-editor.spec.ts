import { TestBed } from '@angular/core/testing';
import type { SeatingDoor } from '@lfd/backoffice-contracts';
import { SetupEditor } from '@lfd/seating-ui';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { click, layout, pick, room, roomSetup } from '../seating-fixtures';

const DOOR: SeatingDoor = {
  name: '',
  wall: 'top',
  atCm: 500,
  widthCm: 90,
  flipped: false,
  emergency: false,
};

async function render(inputs: Readonly<Record<string, unknown>> = {}) {
  const fixture = TestBed.createComponent(SetupEditor);
  fixture.componentRef.setInput('room', room({ doors: [DOOR] }));
  fixture.componentRef.setInput('editable', true);
  for (const [name, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(name, value);
  }
  const saved = vi.fn();
  fixture.componentInstance.saved.subscribe(saved);
  document.body.append(fixture.nativeElement);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, editor: fixture.componentInstance, saved, root };
}

const press = (key: string, more: KeyboardEventInit = {}, target: EventTarget = document) =>
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...more }));

describe('SetupEditor', () => {
  afterEach(() => document.body.replaceChildren());

  it('rend le nom et les tables, sans clé d’écran', async () => {
    const { editor, saved, root } = await render();
    expect(editor.dirty()).toBe(false);
    click(root, '[data-element="round"] button');
    expect(editor.canSave()).toBe(false);
    editor.set({ name: ' Cabaret ' });
    editor.save();
    expect(saved).toHaveBeenCalledOnce();
    const [drawing] = saved.mock.calls[0] ?? [];
    expect(drawing).toEqual({
      name: 'Cabaret',
      tables: [expect.objectContaining({ number: 1, shape: 'round' })],
    });
    expect(drawing.tables[0]).not.toHaveProperty('key');
  });

  it('le décor se voit et ne se touche pas', async () => {
    const { root } = await render();
    expect(pick(root, '[data-door="0"]').getAttribute('role')).toBe('img');
    expect(root.querySelector('[data-element="door"]')).toBeNull();
    expect(root.querySelector('[data-element="round"]')).not.toBeNull();
  });

  it('ne s’enregistre que modifiée, sans deux tables au même numéro', async () => {
    const { editor } = await render({ setup: roomSetup() });
    expect(editor.canSave()).toBe(false);
    editor.add(layout(1));
    expect(editor.dirty()).toBe(true);
    expect(editor.canSave()).toBe(false);
    editor.change({ key: 'new-1', layout: layout(2) });
    expect(editor.canSave()).toBe(true);
    editor.remove('new-1');
    expect(editor.dirty()).toBe(false);
  });

  it('une copie est à enregistrer telle quelle, et n’a rien à annuler', async () => {
    const copied = { name: 'Dîner assis (copie)', tables: [layout(1), layout(2, { xCm: 600 })] };
    const { editor, saved } = await render({ copied });
    expect(editor.dirty()).toBe(true);
    expect(editor.canUndo()).toBe(false);
    editor.save();
    expect(saved).toHaveBeenCalledExactlyOnceWith(copied);
  });

  it('⌘Z annule, ⇧⌘Z et Ctrl+Y rétablissent ; Suppr retire la table choisie', async () => {
    const { fixture, editor, root } = await render({ setup: roomSetup() });
    press('Enter', {}, pick(root, '[data-table="1"]'));
    await fixture.whenStable();
    press('Delete');
    expect(editor.draft().tables).toEqual([]);
    press('z', { metaKey: true });
    expect(editor.draft().tables).toHaveLength(1);
    expect(editor.dirty()).toBe(false);
    press('z', { metaKey: true, shiftKey: true });
    expect(editor.draft().tables).toEqual([]);
    press('z', { ctrlKey: true });
    press('y', { ctrlKey: true });
    expect(editor.draft().tables).toEqual([]);
  });

  it('une relecture identique garde le dessin ; changée ailleurs, elle le remplace', async () => {
    const { fixture, editor } = await render({ setup: roomSetup() });
    editor.set({ name: 'Autre nom' });
    fixture.componentRef.setInput('setup', roomSetup());
    await fixture.whenStable();
    expect(editor.draft().name).toBe('Autre nom');
    fixture.componentRef.setInput('setup', roomSetup({ name: 'Renommée ailleurs' }));
    await fixture.whenStable();
    expect(editor.draft().name).toBe('Renommée ailleurs');
  });

  it('en lecture seule, ni enregistrer, ni annuler, ni poser', async () => {
    const { editor, root } = await render({ setup: roomSetup(), editable: false });
    expect(root.querySelector('[data-save], [data-undo], [data-element]')).toBeNull();
    editor.set({ name: 'Autre nom' });
    press('z', { metaKey: true });
    expect(editor.draft().name).toBe('Autre nom');
    expect(editor.canSave()).toBe(false);
  });
});
