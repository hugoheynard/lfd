import { TestBed } from '@angular/core/testing';
import type { SeatingPlanView } from '@lfd/backoffice-contracts';
import { GatherPanel, GuestMovePanel, PlacePanel, SeatingBoard } from '@lfd/seating-ui';
import { FoldPanelHostService } from 'fold-ng';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  booking,
  celebration,
  click,
  layout,
  layOutFloor,
  party,
  plan,
  request,
} from '../seating-fixtures';

const TABLES = { t_1: layout(1), t_2: layout(2, { xCm: 700, yCm: 500 }) };
const ON_TABLE_2 = { clientX: 700, clientY: 500 };

async function render(held: SeatingPlanView, answer?: unknown) {
  const open = vi.fn(() => ({ closed: Promise.resolve(answer) }));
  TestBed.configureTestingModule({
    providers: [{ provide: FoldPanelHostService, useValue: { open } }],
  });
  const fixture = TestBed.createComponent(SeatingBoard);
  fixture.componentRef.setInput('plan', held);
  fixture.componentRef.setInput('editable', true);
  const board = fixture.componentInstance;
  const placed = vi.fn();
  const guestMoved = vi.fn();
  const gathered = vi.fn();
  board.placed.subscribe(placed);
  board.guestMoved.subscribe(guestMoved);
  board.gathered.subscribe(gathered);
  document.body.append(fixture.nativeElement);
  await fixture.whenStable();
  return {
    fixture,
    board,
    open,
    placed,
    guestMoved,
    gathered,
    root: fixture.nativeElement as HTMLElement,
  };
}

const bookings = (...bookingRefs: string[]) =>
  ({ kind: 'bookings', bookingRefs, name: 'x' }) as const;

describe('SeatingBoard', () => {
  beforeEach(() => layOutFloor());
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
  });

  it('un dépôt sur une table place ; à côté, rien ne part', async () => {
    const { board, placed } = await render(plan([booking('A', [null, null])], TABLES));
    board.carry({ load: bookings('A'), spot: ON_TABLE_2, dropped: false });
    expect(placed).not.toHaveBeenCalled();
    board.carry({ load: bookings('A'), spot: { clientX: 450, clientY: 20 }, dropped: true });
    expect(placed).not.toHaveBeenCalled();
    board.carry({ load: bookings('A'), spot: ON_TABLE_2, dropped: true });
    expect(placed).toHaveBeenCalledExactlyOnceWith({
      bookingRefs: ['A'],
      tableIds: ['t_2'],
      sectionNumber: null,
    });
  });

  it('un groupe plus grand que la table demande plusieurs tables, la visée déjà cochée', async () => {
    const big = plan([booking('A', [null, null, null, null, null])], TABLES);
    const { board, open, placed } = await render(big, {
      tableIds: ['t_2', 't_1'],
      sectionNumber: null,
    });
    board.carry({ load: bookings('A'), spot: ON_TABLE_2, dropped: true });
    await vi.waitFor(() =>
      expect(placed).toHaveBeenCalledExactlyOnceWith({
        bookingRefs: ['A'],
        tableIds: ['t_2', 't_1'],
        sectionNumber: null,
      }),
    );
    expect(open).toHaveBeenCalledExactlyOnceWith(PlacePanel, {
      data: expect.objectContaining({ guestCount: 5, preselected: ['t_2'] }),
    });
  });

  it('une tablée verrouillée sur deux tables les redemande toutes', async () => {
    const spread = plan(
      [
        booking('A', [['t_1', 1]], { partyId: 'p_1' }),
        booking('B', [['t_2', 1]], { partyId: 'p_1' }),
      ],
      TABLES,
      [party(['A', 'B'], { locked: true })],
    );
    const { board, open, placed } = await render(spread);
    board.carry({ load: bookings('A'), spot: ON_TABLE_2, dropped: true });
    await vi.waitFor(() => expect(open).toHaveBeenCalledOnce());
    expect(open).toHaveBeenCalledWith(PlacePanel, {
      data: expect.objectContaining({ guestCount: 2 }),
    });
    expect(placed).not.toHaveBeenCalled();
  });

  it('« Placer à… » et « Sa place… » font au clavier ce que fait le glisser', async () => {
    const held = plan([booking('A', [null]), booking('B', [['t_1', 1]])], TABLES);
    const place = await render(held, { tableIds: ['t_1'], sectionNumber: null });
    await place.board.askTables(['A']);
    expect(place.placed).toHaveBeenCalledExactlyOnceWith({
      bookingRefs: ['A'],
      tableIds: ['t_1'],
      sectionNumber: null,
    });
    TestBed.resetTestingModule();
    const move = await render(held, { tableId: 't_1', seatNumber: 3 });
    await move.board.askSeat('A-1');
    expect(move.open).toHaveBeenCalledWith(GuestMovePanel, {
      data: expect.objectContaining({
        name: 'invité de Famille A',
        tables: [
          { id: 't_1', number: 1, openSeats: [2, 3, 4] },
          { id: 't_2', number: 2, openSeats: [1, 2, 3, 4] },
        ],
      }),
    });
    expect(move.guestMoved).toHaveBeenCalledExactlyOnceWith({
      guestRef: 'A-1',
      tableId: 't_1',
      seatNumber: 3,
    });
  });

  it('la table qu’on fête suit la réservation', async () => {
    const celebrations = [celebration()];
    const { fixture, root } = await render(
      plan([booking('A', [['t_1', 1]])], TABLES, [], { celebrations }),
    );
    expect(root.querySelector('[data-table="1"] [data-celebration]')).not.toBeNull();
    fixture.componentRef.setInput(
      'plan',
      plan([booking('A', [['t_2', 1]])], TABLES, [], { celebrations }),
    );
    await fixture.whenStable();
    expect(root.querySelector('[data-table="1"] [data-celebration]')).toBeNull();
    expect(root.querySelector('[data-table="2"] [data-celebration]')).not.toBeNull();
  });

  describe('une demande de client', () => {
    const ASKED = request('A', 'B', { targetTableNumbers: [1] });
    type Seats = Parameters<typeof booking>[1];

    /** Accepte la demande, puis rend le plan relu : A et B réunies. */
    async function accept(askerSeats: Seats, targetSeats: Seats, answer?: unknown, locked = false) {
      const held = (partyId: string | null) => [
        booking('A', askerSeats, { partyId }),
        booking('B', targetSeats, { partyId }),
      ];
      const shown = await render(plan(held(null), TABLES, [], { requests: [ASKED] }), answer);
      const decided = vi.fn();
      shown.board.requestDecided.subscribe(decided);
      click(shown.root, '[data-accept]');
      expect(decided).toHaveBeenCalledExactlyOnceWith({ requestId: 'A-B', accepted: true });
      await shown.fixture.whenStable();
      expect(shown.root.querySelector('[data-follow-up]')).toBeNull();
      shown.fixture.componentRef.setInput(
        'plan',
        plan(held('p_1'), TABLES, [party(['A', 'B'], { locked })]),
      );
      await shown.fixture.whenStable();
      return shown;
    }

    it('acceptée, propose de placer qui attend, à la table rejointe', async () => {
      const { fixture, root, open, placed } = await accept([null, null], [['t_1', 1]], {
        tableIds: ['t_1'],
        sectionNumber: null,
      });
      const next = root.querySelector('[data-follow-up]');
      expect(root.querySelector('[data-gathered]')?.textContent).toContain(
        'Personne n’a changé de place',
      );
      expect(next?.textContent).toContain('Placer Famille A…');
      click(root, '[data-follow-up]');
      await vi.waitFor(() =>
        expect(placed).toHaveBeenCalledExactlyOnceWith({
          bookingRefs: ['A'],
          tableIds: ['t_1'],
          sectionNumber: null,
        }),
      );
      expect(open).toHaveBeenCalledWith(PlacePanel, {
        data: expect.objectContaining({ preselected: ['t_1'] }),
      });
      await fixture.whenStable();
      expect(root.querySelector('[data-follow-up]')).toBeNull();
    });

    it('acceptée, propose de déplacer qui est assis ailleurs', async () => {
      const { root } = await accept([['t_2', 1]], [['t_1', 1]]);
      expect(root.querySelector('[data-follow-up]')?.textContent).toContain('Déplacer Famille A…');
    });

    it('acceptée, personne n’est encore placé : propose de placer les deux', async () => {
      const { root } = await accept([null], [null]);
      expect(root.querySelector('[data-follow-up]')?.textContent).toContain(
        'Placer Famille A et Famille B…',
      );
    });

    it('acceptée dans une tablée verrouillée : nomme tous ceux qui bougeront', async () => {
      const { root } = await accept([null], [['t_1', 1]], undefined, true);
      expect(root.querySelector('[data-follow-up]')?.textContent).toContain(
        'Placer Famille A et Famille B…',
      );
    });

    it('acceptée, déjà à la même table : plus rien à faire', async () => {
      const { root } = await accept([['t_1', 2]], [['t_1', 1]]);
      expect(root.querySelector('[data-gathered]')).toBeNull();
    });

    it('la table rejointe est pleine : elle n’est pas cochée d’avance', async () => {
      const full: Seats = [
        ['t_1', 1],
        ['t_1', 2],
        ['t_1', 3],
        ['t_1', 4],
      ];
      const { root, open } = await accept([null], full);
      click(root, '[data-follow-up]');
      expect(open).toHaveBeenCalledWith(PlacePanel, {
        data: expect.objectContaining({ preselected: [] }),
      });
    });

    it('refusée, ou pas prise par le serveur : aucune proposition', async () => {
      const held = plan([booking('A', [null]), booking('B', [['t_1', 1]])], TABLES, [], {
        requests: [ASKED],
      });
      const { fixture, root } = await render(held);
      click(root, '[data-accept]');
      fixture.componentRef.setInput('plan', { ...held });
      await fixture.whenStable();
      expect(root.querySelector('[data-gathered]')).toBeNull();
      click(root, '[data-decline]');
      fixture.componentRef.setInput('plan', { ...held, requests: [] });
      await fixture.whenStable();
      expect(root.querySelector('[data-requests], [data-gathered]')).toBeNull();
    });

    it('le clavier passe de « Accepter » à la suite proposée', async () => {
      const { fixture, root } = await accept([null], [['t_1', 1]]);
      fixture.componentRef.setInput('busy', true);
      await fixture.whenStable();
      fixture.componentRef.setInput('busy', false);
      await fixture.whenStable();
      expect(document.activeElement).toBe(root.querySelector('[data-follow-up]'));
    });
  });

  it('réunit la réservation avec celles choisies', async () => {
    const { board, open, gathered } = await render(
      plan([booking('A', [null]), booking('B', [null])], TABLES),
      ['B'],
    );
    await board.askGathering('A');
    expect(open).toHaveBeenCalledWith(GatherPanel, {
      data: expect.objectContaining({ candidates: [booking('B', [null])] }),
    });
    expect(gathered).toHaveBeenCalledExactlyOnceWith(['A', 'B']);
  });

  it('pendant un geste, aucun second geste ne part', async () => {
    const { fixture, board, open, placed } = await render(plan([booking('A', [null])], TABLES));
    fixture.componentRef.setInput('busy', true);
    await fixture.whenStable();
    board.carry({ load: bookings('A'), spot: ON_TABLE_2, dropped: true });
    await board.askTables(['A']);
    expect(placed).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });

  it('dit l’écart entre les places et les convives, et ceux qui ne sont pas côte à côte', async () => {
    const { root } = await render(
      plan(
        [
          booking('A', [['t_1', 1]], { partyId: 'p_1' }),
          booking('B', [['t_1', 3]], { partyId: 'p_1' }),
          booking('C', [null, null, null]),
        ],
        { t_1: layout(1) },
        [party(['A', 'B'], { scattered: true })],
      ),
    );
    expect(root.querySelector('[data-gap]')?.textContent).toContain('Il manque 1 place');
    expect(root.querySelector('[data-scattered-notice]')?.textContent).toContain(
      'Famille A, Famille B (Table 1)',
    );
  });

  it('la recherche et les deux listes trient les réservations', async () => {
    const { fixture, board, root } = await render(
      plan([booking('A', [null]), booking('B', [null]), booking('C', [['t_1', 1]])], TABLES),
    );
    const shown = () =>
      [...root.querySelectorAll('[data-unit]')].map((unit) => unit.getAttribute('data-unit'));
    expect(shown()).toEqual(['booking:A', 'booking:B']);
    board.term.set('FAMILLE b');
    await fixture.whenStable();
    expect(shown()).toEqual(['booking:B']);
    board.term.set('');
    board.side.set('placed');
    await fixture.whenStable();
    expect(shown()).toEqual(['booking:C']);
  });

  it('le focus revient à la liste quand la réservation placée l’a quittée', async () => {
    const { fixture, board, root } = await render(plan([booking('A', [null])], TABLES));
    board.carry({ load: bookings('A'), spot: ON_TABLE_2, dropped: true });
    fixture.componentRef.setInput('busy', true);
    await fixture.whenStable();
    fixture.componentRef.setInput('plan', plan([booking('A', [['t_2', 1]])], TABLES));
    fixture.componentRef.setInput('busy', false);
    await fixture.whenStable();
    expect(document.activeElement).toBe(root.querySelector('[data-list]'));
  });
});
