import { TestBed } from '@angular/core/testing';
import { type SeatingDrag, UnitCard, unitsOf } from '@lfd/seating-ui';
import { describe, expect, it, vi } from 'vitest';

import { booking, click, party, pick, plan, pointer } from '../seating-fixtures';

async function render(locked: boolean, editable = true) {
  const held = plan(
    [
      booking('A', [['t_1', 1], null], { partyId: 'p_1' }),
      booking('B', [['t_1', 3]], { partyId: 'p_1' }),
    ],
    undefined,
    [party(['A', 'B'], { locked, scattered: true })],
  );
  const fixture = TestBed.createComponent(UnitCard);
  fixture.componentRef.setInput('unit', unitsOf(held)[0]);
  fixture.componentRef.setInput('editable', editable);
  const dragged = vi.fn<(drag: SeatingDrag) => void>();
  fixture.componentInstance.dragged.subscribe(dragged);
  await fixture.whenStable();
  return {
    fixture,
    card: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    dragged,
  };
}

function drag(root: HTMLElement, selector: string, pointerType = 'mouse'): void {
  const element = pick(root, selector);
  element.dispatchEvent(pointer('pointerdown', 10, 10, pointerType));
  element.dispatchEvent(pointer('pointermove', 60, 60, pointerType));
  element.dispatchEvent(pointer('pointerup', 60, 60, pointerType));
}

const loadOf = (dragged: ReturnType<typeof vi.fn<(drag: SeatingDrag) => void>>) =>
  dragged.mock.lastCall?.[0].load;

describe('UnitCard', () => {
  it('dit où en est la tablée, son cadenas et ses places éloignées', async () => {
    const { root } = await render(true);
    expect(root.querySelector('[data-progress]')?.textContent).toContain(
      '1 à placer sur 3 · Table 1',
    );
    expect(root.querySelector('[data-locked]')).not.toBeNull();
    expect(root.querySelector('[data-scattered]')).not.toBeNull();
  });

  it('une réservation se glisse seule, sauf verrouillée : alors tout suit', async () => {
    const free = await render(false);
    drag(free.root, '[data-booking="B"]');
    expect(loadOf(free.dragged)).toMatchObject({ kind: 'bookings', bookingRefs: ['B'] });
    const locked = await render(true);
    drag(locked.root, '[data-booking="B"]');
    expect(loadOf(locked.dragged)).toMatchObject({ bookingRefs: ['A', 'B'] });
  });

  it('au doigt, seule la poignée attrape', async () => {
    const { root, dragged } = await render(false);
    drag(root, '[data-booking="B"] .name', 'touch');
    expect(dragged).not.toHaveBeenCalled();
    drag(root, '[data-booking="B"] [data-drag-handle]', 'touch');
    expect(dragged).toHaveBeenLastCalledWith(expect.objectContaining({ dropped: true }));
  });

  it('dépliée, un convive sans nom se lit et se glisse seul', async () => {
    const { fixture, root, dragged } = await render(false);
    click(root, '[data-booking="B"] [data-guests]');
    await fixture.whenStable();
    expect(root.querySelector('[data-guest="B-1"]')?.textContent).toContain('invité de Famille B');
    drag(root, '[data-guest="B-1"]');
    expect(loadOf(dragged)).toEqual({
      kind: 'guest',
      guestRef: 'B-1',
      name: 'invité de Famille B',
    });
  });

  it('chaque geste a son bouton ; en lecture seule, aucun', async () => {
    const { card, root } = await render(false);
    const place = vi.fn();
    const lock = vi.fn();
    const release = vi.fn();
    card.placeAsked.subscribe(place);
    card.lockChanged.subscribe(lock);
    card.released.subscribe(release);
    click(root, '[data-place]');
    click(root, '[data-lock]');
    click(root, '[data-release]');
    expect(place).toHaveBeenCalledWith(['A', 'B']);
    expect(lock).toHaveBeenCalledWith(true);
    expect(release).toHaveBeenCalledWith(['A', 'B']);
    const reader = await render(false, false);
    expect(
      reader.root.querySelector('[data-place], [data-lock], [data-release], [data-more]'),
    ).toBeNull();
    drag(reader.root, '[data-booking="B"]');
    expect(reader.dragged).not.toHaveBeenCalled();
  });
});
