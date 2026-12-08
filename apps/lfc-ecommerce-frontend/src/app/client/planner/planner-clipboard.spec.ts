import { draftKey } from './planner-cards';
import { clipboardOf, pasteSet, type PasteSetContext } from './planner-clipboard';
import { cellKey, draftCell, type PlannerCell } from './planner-grid';
import { lineCheck, PLANNER_DAY, PLANNER_NEXT_DAY, PLANNER_ROUTING } from './planner.fixture';

const EARLY = { start: '07:00', end: '09:00' };
const ROUTING = {
  method: PLANNER_ROUTING.method,
  deliveryAddress: PLANNER_ROUTING.deliveryAddress,
  pickupAddressId: PLANNER_ROUTING.pickupAddressId,
};
const ANCHOR = '2031-03-07';
const ANCHOR_NEXT = '2031-03-08';
const CLOSED = { cause: 'deadline_closed' as const, reason: 'Fermé ce jour-là.' };

function filled(key: string, day: string, window = EARLY as typeof EARLY | null): PlannerCell {
  return {
    ...draftCell(key, day, window, window === null ? null : ROUTING),
    lines: [{ sku: 'VIE-001', quantity: 6 }],
  };
}

function context(overrides: Partial<PasteSetContext> = {}): PasteSetContext {
  return { cells: [], checks: [], accepts: () => true, rank: 0, ...overrides };
}

describe('Copier un ensemble, coller à partir d’un jour', () => {
  const first = filled(cellKey(PLANNER_DAY, EARLY), PLANNER_DAY);
  const second = filled(cellKey(PLANNER_NEXT_DAY, EARLY), PLANNER_NEXT_DAY);

  it('copie les commandes garnies, chacune avec son écart depuis le premier jour', () => {
    const empty = draftCell(draftKey(PLANNER_DAY, 1), PLANNER_DAY, null, null);
    const clip = clipboardOf([second, empty, first]);

    expect(clip?.items.map((item) => [item.from, item.offsetDays])).toEqual([
      [first.key, 0],
      [second.key, 1],
    ]);
    expect(clipboardOf([empty])).toBeNull();
  });

  it('colle à partir du jour visé en gardant l’écart, mode et créneau compris', () => {
    const clip = clipboardOf([first, second]);
    const result = pasteSet(clip!, ANCHOR, context());

    expect(result.cards.map((card) => [card.key, card.routing, card.columnId])).toEqual([
      [cellKey(ANCHOR, EARLY), ROUTING, null],
      [cellKey(ANCHOR_NEXT, EARLY), ROUTING, null],
    ]);
    expect(result).toMatchObject({ skippedOrders: 0, skippedLines: 0 });
  });

  it('n’écrase rien : un créneau déjà pris laisse la nouvelle commande sans choix', () => {
    const there = filled(cellKey(ANCHOR, EARLY), ANCHOR);
    const result = pasteSet(clipboardOf([first])!, ANCHOR, context({ cells: [there], rank: 4 }));

    expect(result.cards).toEqual([
      expect.objectContaining({
        key: draftKey(ANCHOR, 5),
        window: null,
        routing: null,
        lines: first.lines,
      }),
    ]);
    expect(result.rank).toBe(5);
  });

  it('deux éléments au même créneau le même jour : le second reste sans choix', () => {
    const twin = filled('autre', PLANNER_DAY);
    const result = pasteSet(clipboardOf([first, twin])!, ANCHOR, context());

    expect(result.cards.map((card) => card.window)).toEqual([EARLY, null]);
  });

  it('un jour qui n’accepte rien (passé, fermé, hors période) est sauté et compté', () => {
    const result = pasteSet(
      clipboardOf([first, second])!,
      ANCHOR,
      context({ accepts: (day) => day !== ANCHOR_NEXT }),
    );

    expect(result.cards.map((card) => card.day)).toEqual([ANCHOR]);
    expect(result.skippedOrders).toBe(1);
  });

  it('une ligne fermée ce jour-là est sautée ; sans ligne restante, la commande l’est aussi', () => {
    const mixed = { ...first, lines: [...first.lines, { sku: 'PAI-001', quantity: 2 }] };
    const checks = [
      lineCheck({ sku: 'VIE-001', day: ANCHOR, quantityIndependent: true, blocking: CLOSED }),
    ];
    const result = pasteSet(clipboardOf([mixed, second])!, ANCHOR, context({ checks }));
    expect(result.cards[0]?.lines).toEqual([{ sku: 'PAI-001', quantity: 2 }]);
    expect(result).toMatchObject({ skippedLines: 1, skippedOrders: 0 });

    const alone = pasteSet(clipboardOf([first])!, ANCHOR, context({ checks }));
    expect(alone).toMatchObject({ cards: [], skippedLines: 1, skippedOrders: 1 });
  });
});
