import { TestBed } from '@angular/core/testing';
import { GatherPanel, GuestMovePanel, PlacePanel, TableSeats } from '@lfd/seating-ui';
import { describe, expect, it, vi } from 'vitest';

import { booking, click, panelRef, plan } from '../seating-fixtures';

const CHOICES = [
  { id: 't_1', number: 1, seats: 4, free: 3, sections: [] },
  { id: 't_2', number: 2, seats: 4, free: 0, sections: [] },
  { id: 't_3', number: 3, seats: 6, free: 6, sections: [] },
  {
    id: 't_4',
    number: 4,
    seats: 8,
    free: 5,
    sections: [
      { number: 1, seats: 4, free: 2 },
      { number: 2, seats: 4, free: 3 },
    ],
  },
];

async function renderPlace(guestCount: number, preselected: readonly string[] = []) {
  const { close, provider } = panelRef();
  TestBed.configureTestingModule({ providers: [provider] });
  const fixture = TestBed.createComponent(PlacePanel);
  fixture.componentRef.setInput('data', {
    title: 'Placer Famille A',
    guestCount,
    choices: CHOICES,
    preselected,
  });
  await fixture.whenStable();
  return {
    fixture,
    panel: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    close,
  };
}

describe('PlacePanel', () => {
  it('liste les tables et leurs places libres', async () => {
    const { root } = await renderPlace(2);
    expect(root.textContent).toContain('Table 1 — 3 libres sur 4');
    expect(root.textContent).toContain('Table 2 — complète');
  });

  it('demande assez de places, puis rend les tables dans l’ordre coché', async () => {
    const { fixture, panel, root, close } = await renderPlace(8, ['t_3']);
    expect(root.querySelector('[data-missing]')?.textContent).toContain('Il manque 2 places');
    panel.submit();
    expect(close).not.toHaveBeenCalled();
    panel.toggle('t_1', true);
    await fixture.whenStable();
    expect(root.querySelector('[data-missing]')).toBeNull();
    panel.submit();
    expect(close).toHaveBeenCalledExactlyOnceWith({
      tableIds: ['t_3', 't_1'],
      sectionNumber: null,
    });
  });

  it('une seule table découpée cochée : on peut choisir la partie', async () => {
    const { fixture, panel, root, close } = await renderPlace(3, ['t_4']);
    expect(root.querySelector('[data-section-choice]')).not.toBeNull();
    panel.section.set(1);
    await fixture.whenStable();
    expect(root.querySelector('[data-missing]')?.textContent).toContain('Il manque 1 place');
    panel.section.set(2);
    panel.submit();
    expect(close).toHaveBeenCalledExactlyOnceWith({ tableIds: ['t_4'], sectionNumber: 2 });
    panel.toggle('t_1', true);
    await fixture.whenStable();
    expect(root.querySelector('[data-section-choice]')).toBeNull();
  });
});

describe('GuestMovePanel', () => {
  it('sans chaise choisie, la première libre ; changer de table y revient', async () => {
    const { close, provider } = panelRef();
    TestBed.configureTestingModule({ providers: [provider] });
    const fixture = TestBed.createComponent(GuestMovePanel);
    fixture.componentRef.setInput('data', {
      name: 'Ada',
      tables: [
        { id: 't_1', number: 1, openSeats: [2, 3] },
        { id: 't_3', number: 3, openSeats: [1] },
      ],
    });
    await fixture.whenStable();
    const panel = fixture.componentInstance;
    panel.submit();
    expect(close).not.toHaveBeenCalled();
    panel.tableId.set('t_1');
    panel.seat.set(3);
    panel.submit();
    expect(close).toHaveBeenLastCalledWith({ tableId: 't_1', seatNumber: 3 });
    panel.tableId.set('t_3');
    panel.submit();
    expect(close).toHaveBeenLastCalledWith({ tableId: 't_3', seatNumber: null });
  });
});

describe('GatherPanel', () => {
  it('cherche, garde ce qui est coché, et prévient d’une fusion', async () => {
    const { close, provider } = panelRef();
    TestBed.configureTestingModule({ providers: [provider] });
    const fixture = TestBed.createComponent(GatherPanel);
    fixture.componentRef.setInput('data', {
      booking: booking('A', [null]),
      candidates: [booking('B', [null]), booking('C', [null], { partyId: 'p_2' })],
    });
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const panel = fixture.componentInstance;
    panel.toggle('C', true);
    panel.term.set('famille b');
    await fixture.whenStable();
    expect(root.querySelectorAll('[data-candidate]')).toHaveLength(2);
    expect(root.querySelector('[data-merges]')).not.toBeNull();
    panel.submit();
    expect(close).toHaveBeenCalledExactlyOnceWith(['C']);
  });
});

describe('TableSeats', () => {
  it('lit la table chaise par chaise, et propose de déplacer chacun', async () => {
    const [table] = plan([booking('A', [['t_1', 2]])]).tables;
    const fixture = TestBed.createComponent(TableSeats);
    fixture.componentRef.setInput('table', table);
    fixture.componentRef.setInput(
      'occupants',
      new Map([['t_1#2', { guestRef: 'A-1', name: 'Ada', initials: 'A' }]]),
    );
    fixture.componentRef.setInput('editable', true);
    const asked = vi.fn();
    fixture.componentInstance.guestMoveAsked.subscribe(asked);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.textContent).toContain('3 places libres sur 4');
    expect(root.querySelector('[data-seat-line="1"]')?.textContent).toContain('libre');
    click(root, '[data-seat-line="2"] [data-move]');
    expect(asked).toHaveBeenCalledExactlyOnceWith('A-1');
  });
});
