import { TestBed } from '@angular/core/testing';
import type { SeatingRoomView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { lookup, room } from '../__tests__/seating-fixtures';
import { SeatingPlanOpening } from './seating-plan-opening';

async function render(rooms: readonly SeatingRoomView[], held = lookup(null)) {
  const fixture = TestBed.createComponent(SeatingPlanOpening);
  fixture.componentRef.setInput('lookup', held);
  fixture.componentRef.setInput('rooms', rooms);
  const opened = vi.fn();
  fixture.componentInstance.opened.subscribe(opened);
  await fixture.whenStable();
  return {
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
      expect.objectContaining({ roomId: null, widthCm: 1250, lengthCm: 1000 }),
    );
  });

  it('sans aucun tarif, dit quoi faire', async () => {
    const { form, root } = await render([], { ...lookup(null), categories: [] });
    expect(root.querySelector('[data-no-category]')).not.toBeNull();
    expect(form.canOpen()).toBe(false);
  });
});
