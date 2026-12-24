import { TestBed } from '@angular/core/testing';
import { FloorDesigner } from '@lfd/seating-ui';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  click,
  layout,
  layOutFloor,
  pick,
  pointer,
  room,
  roomSetup,
  space,
} from '../seating-fixtures';

/** Deux espaces de 10 m sur 8 m, côte à côte, une table dans chacun. */
async function render() {
  const fixture = TestBed.createComponent(FloorDesigner);
  const { componentRef, componentInstance: designer } = fixture;
  componentRef.setInput('spaces', [space(1), space(2, { xCm: 1000 })]);
  componentRef.setInput('tables', [
    { ...layout(1, { xCm: 500, yCm: 400 }), key: 'a' },
    { ...layout(2, { xCm: 1500, yCm: 400 }), key: 'b' },
  ]);
  componentRef.setInput('editable', true);
  const added = vi.fn();
  const moved = vi.fn();
  const removed = vi.fn();
  const tableMoved = vi.fn();
  designer.spaceAdded.subscribe(added);
  designer.spaceMoved.subscribe(moved);
  const laidOut = vi.fn();
  designer.spaceLaidOut.subscribe(laidOut);
  designer.spaceRemoved.subscribe(removed);
  designer.changed.subscribe(tableMoved);
  document.body.append(fixture.nativeElement);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const send = async (selector: string, event: Event): Promise<void> => {
    pick(root, selector).dispatchEvent(event);
    await fixture.whenStable();
  };
  return { fixture, designer, root, send, added, laidOut, moved, removed, tableMoved };
}

describe('Les espaces d’un plan', () => {
  // L’air laisse la place des étiquettes : il suit la largeur du plan.
  beforeEach(() => layOutFloor(2000, 800, (2.2 * 2000) / 45));
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
  });

  it('se glisse par son étiquette, et ses tables le suivent', async () => {
    const { send, root, moved } = await render();
    await send('[data-space-tag="2"]', pointer('pointerdown', 1050, -20));
    await send('[data-space-tag="2"]', pointer('pointermove', 1052, 480));
    expect(pick(root, '[data-table="2"]').getAttribute('transform')).toContain('1500 900');
    expect(pick(root, '[data-table="1"]').getAttribute('transform')).toContain('500 400');
    await send('[data-space-tag="2"]', pointer('pointerup', 1052, 480));
    expect(moved).toHaveBeenCalledExactlyOnceWith({ number: 2, to: { xCm: 1000, yCm: 500 } });
  });

  it('Échap le ramène avec ses tables', async () => {
    const { send, root, moved } = await render();
    await send('[data-space-tag="2"]', pointer('pointerdown', 1050, -20));
    await send('[data-space-tag="2"]', pointer('pointermove', 1052, 480));
    await send('.canvas', new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(pick(root, '[data-table="2"]').getAttribute('transform')).toContain('1500 400');
    expect(moved).not.toHaveBeenCalled();
  });

  it('une table passe d’un espace à l’autre', async () => {
    const { send, tableMoved } = await render();
    await send('[data-table="1"]', pointer('pointerdown', 500, 400));
    await send('.canvas', pointer('pointermove', 1300, 200));
    await send('.canvas', pointer('pointerup', 1300, 200));
    expect(tableMoved).toHaveBeenCalledExactlyOnceWith({
      key: 'a',
      layout: expect.objectContaining({ number: 1, xCm: 1300, yCm: 200 }),
    });
  });

  it('propose les espaces du lieu qui n’y sont pas encore, et les ajoute à droite', async () => {
    const { fixture, root, added } = await render();
    fixture.componentRef.setInput('rooms', [
      room({ id: 'room_1' }),
      room({ id: 'room_9', name: 'La Terrasse' }),
    ]);
    await fixture.whenStable();
    expect(root.querySelector('[data-element="room_1"]')).toBeNull();
    click(root, '[data-element="room_9"] button');
    expect(added).toHaveBeenCalledExactlyOnceWith({
      roomId: 'room_9',
      setupId: null,
      xCm: 2000,
      yCm: 0,
    });
  });

  it('range par espace une entrée par mise en place ; posé, toutes disparaissent', async () => {
    const { fixture, root, send, added } = await render();
    // La mise en place reprise porte l'identifiant de son espace.
    const setups = [roomSetup({ id: 'room_9' }), roomSetup({ id: 'setup_2', name: 'Cabaret' })];
    fixture.componentRef.setInput('rooms', [room({ id: 'room_9', setups })]);
    await fixture.whenStable();
    const shelf = pick(root, '[data-space-shelf="room_9"]');
    const labels = [...shelf.querySelectorAll('.label')].map((one) =>
      one.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(labels).toEqual([
      'Dîner assis 1 table · 4 places',
      'Cabaret 1 table · 4 places',
      'Sans table',
    ]);
    const base = '[data-element="room_9/room_9"]';
    click(root, `${base} button`);
    expect(added).toHaveBeenLastCalledWith(
      expect.objectContaining({ roomId: 'room_9', setupId: 'room_9' }),
    );
    const cabaret = '[data-element="room_9/setup_2"]';
    await send(cabaret, pointer('pointerdown', 0, 0));
    await send(cabaret, pointer('pointermove', 1000, 850));
    expect(root.querySelector('[data-space-preview]')).not.toBeNull();
    await send(cabaret, pointer('pointerup', 1000, 850));
    expect(added).toHaveBeenLastCalledWith(
      expect.objectContaining({ roomId: 'room_9', setupId: 'setup_2' }),
    );
    fixture.componentRef.setInput('spaces', [space(1), space(9, { xCm: 1000 })]);
    await fixture.whenStable();
    expect(root.querySelector('[data-space-shelf]')).toBeNull();
  });

  async function choosing(seated: readonly string[] = [], roomId: string | null = 'room_2') {
    const held = await render();
    const { fixture, designer } = held;
    const setups = [roomSetup(), roomSetup({ id: 'setup_2', name: 'Cabaret' })];
    fixture.componentRef.setInput('rooms', [room({ id: 'room_2', setups })]);
    fixture.componentRef.setInput('spaces', [
      space(1),
      space(2, { xCm: 1000, roomId, setupId: roomId === null ? null : 'setup_1' }),
    ]);
    fixture.componentRef.setInput('seated', new Set(seated));
    designer.selectSpace(2);
    await fixture.whenStable();
    const layOut = () => held.root.querySelector<HTMLButtonElement>('[data-lay-out]');
    return { ...held, layOut };
  }

  it('choisi, il montre sa mise en place ; en changer se confirme', async () => {
    const { fixture, root, laidOut, layOut } = await choosing();
    const trigger = pick(root, '[data-space-setup] .lb-trigger');
    expect(trigger.textContent).toContain('Dîner assis');
    expect(layOut()?.disabled).toBe(true);
    // Au clavier : la première lettre choisit.
    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true }));
    await fixture.whenStable();
    expect(trigger.textContent).toContain('Cabaret');
    layOut()?.click();
    await fixture.whenStable();
    expect(laidOut).not.toHaveBeenCalled();
    const buttons = [...root.querySelectorAll<HTMLButtonElement>('lfd-space-setup button')];
    buttons.find((button) => button.textContent?.trim() === 'Confirm')?.click();
    expect(laidOut).toHaveBeenCalledExactlyOnceWith({ number: 2, to: { setupId: 'setup_2' } });
  });

  it('quelqu’un y est assis : fermé, et pourquoi', async () => {
    const { root, layOut } = await choosing(['b']);
    expect(pick(root, 'lfd-space-setup').textContent).toContain(
      'Quelqu’un est assis dans cet espace',
    );
    expect(layOut()?.disabled).toBe(true);
    expect(pick(root, '[data-space-setup] .lb-trigger').matches(':disabled')).toBe(true);
  });

  it('quelqu’un assis dans un AUTRE espace ne ferme rien', async () => {
    const { root } = await choosing(['a']);
    expect(pick(root, 'lfd-space-setup').textContent).not.toContain('Quelqu’un est assis');
  });

  it('dessiné vide, il n’a aucune mise en place à choisir', async () => {
    const { root } = await choosing([], null);
    expect(root.querySelector('lfd-space-setup')).toBeNull();
    expect(root.querySelector('[data-remove-space]')).not.toBeNull();
  });

  it('choisi, il dit ce qu’il contient ; le seul espace ne se retire pas', async () => {
    const { fixture, designer, root } = await render();
    designer.selectSpace(2);
    await fixture.whenStable();
    expect(root.textContent).toContain('10 × 8 m, 1 table.');
    expect(root.querySelector('[data-remove-space]')).not.toBeNull();
    fixture.componentRef.setInput('spaces', [space(2)]);
    await fixture.whenStable();
    expect(root.querySelector('[data-remove-space]')).toBeNull();
  });
});
