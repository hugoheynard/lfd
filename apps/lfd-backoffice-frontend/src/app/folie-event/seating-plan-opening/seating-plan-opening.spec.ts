import { TestBed } from '@angular/core/testing';
import type { SeatingRoomView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { layout, lookup, room, roomSetup } from '../__tests__/seating-fixtures';
import { SeatingPlanOpening } from './seating-plan-opening';

async function render(rooms: readonly SeatingRoomView[], held = lookup(null)) {
  const fixture = TestBed.createComponent(SeatingPlanOpening);
  fixture.componentRef.setInput('lookup', held);
  fixture.componentRef.setInput('rooms', rooms);
  const opened = vi.fn();
  fixture.componentInstance.opened.subscribe(opened);
  await fixture.whenStable();
  return {
    fixture,
    form: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    opened,
  };
}

describe('SeatingPlanOpening', () => {
  it('part de la salle du lieu, une fois les tarifs à table choisis', async () => {
    const { form, opened } = await render([room()]);
    expect(form.canOpen()).toBe(false);
    form.toggle('dinner', true);
    form.open();
    expect(opened).toHaveBeenCalledExactlyOnceWith({
      roomId: 'room_1',
      setupId: 'setup_1',
      widthCm: 1000,
      lengthCm: 800,
      seatedCategoryIds: ['dinner'],
    });
  });

  it('sans salle dessinée, une salle vide à sa taille', async () => {
    const { form, opened } = await render([]);
    form.toggle('dinner', true);
    form.width.set(null);
    expect(form.canOpen()).toBe(false);
    form.width.set(12.5);
    form.open();
    expect(opened).toHaveBeenCalledWith(
      expect.objectContaining({ roomId: null, setupId: null, widthCm: 1250, lengthCm: 1000 }),
    );
  });

  it('une seule mise en place se propose ; à plusieurs, il faut choisir', async () => {
    const cabaret = roomSetup({
      id: 'setup_2',
      name: 'Cabaret',
      tables: [layout(1, { closedSeats: [4] }), layout(2)],
    });
    const { form, opened, root } = await render([
      room({ setups: [cabaret, roomSetup()] }),
      room({ id: 'room_2', name: 'Atelier', setups: [] }),
    ]);
    form.toggle('dinner', true);
    expect(root.querySelector('[data-setup]')).not.toBeNull();
    expect(form.setupId()).toBeNull();
    expect(form.canOpen()).toBe(false);
    form.setupId.set('setup_2');
    form.open();
    expect(opened).toHaveBeenLastCalledWith(
      expect.objectContaining({ roomId: 'room_1', setupId: 'setup_2' }),
    );
    // Un autre espace : la mise en place du premier ne le suit pas.
    form.roomId.set('room_2');
    form.open();
    expect(opened).toHaveBeenLastCalledWith(
      expect.objectContaining({ roomId: 'room_2', setupId: null }),
    );
  });

  it('un espace s’ouvre aussi sans table ; un espace vide n’a rien à choisir', async () => {
    const { form, fixture, opened, root } = await render([room()]);
    form.toggle('dinner', true);
    form.setupId.set('none');
    form.open();
    expect(opened).toHaveBeenLastCalledWith(
      expect.objectContaining({ roomId: 'room_1', setupId: null }),
    );
    form.roomId.set('empty');
    await fixture.whenStable();
    expect(root.querySelector('[data-setup]')).toBeNull();
    form.open();
    expect(opened).toHaveBeenLastCalledWith(
      expect.objectContaining({ roomId: null, setupId: null }),
    );
  });

  it('sans aucun tarif, dit quoi faire', async () => {
    const { form, root } = await render([], { ...lookup(null), categories: [] });
    expect(root.querySelector('[data-no-category]')).not.toBeNull();
    expect(form.canOpen()).toBe(false);
  });
});
