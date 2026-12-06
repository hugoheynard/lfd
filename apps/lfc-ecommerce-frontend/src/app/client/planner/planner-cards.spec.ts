import { cardsOfDay, draftKey, latestRouting, mergeReceived } from './planner-cards';
import { cellKey, draftCell } from './planner-grid';
import {
  plannedColumn,
  plannerView,
  PLANNER_DAY,
  PLANNER_NEXT_DAY,
  PLANNER_ROUTING,
} from './planner.fixture';

const EARLY = { start: '07:00', end: '09:00' };
const LATE = { start: '11:00', end: '12:00' };

describe('Les piles de commandes', () => {
  it('range les commandes d’un jour par heure, celles sans heure à la fin', () => {
    const cells = [
      draftCell(draftKey(PLANNER_DAY, 1), PLANNER_DAY, null, null),
      draftCell(cellKey(PLANNER_DAY, LATE), PLANNER_DAY, LATE, null),
      draftCell(cellKey(PLANNER_NEXT_DAY, EARLY), PLANNER_NEXT_DAY, EARLY, null),
      draftCell(cellKey(PLANNER_DAY, EARLY), PLANNER_DAY, EARLY, null),
    ];

    expect(cardsOfDay(cells, PLANNER_DAY).map((cell) => cell.key)).toEqual([
      cellKey(PLANNER_DAY, EARLY),
      cellKey(PLANNER_DAY, LATE),
      draftKey(PLANNER_DAY, 1),
    ]);
  });

  it('la relecture garde les commandes encore locales et ce qui attend d’être écrit', () => {
    const local = draftCell(draftKey(PLANNER_DAY, 1), PLANNER_DAY, null, null);
    const savedKey = cellKey(PLANNER_DAY, EARLY);
    const pending = { ...draftCell(savedKey, PLANNER_DAY, EARLY, null), lines: [] };
    const current = new Map([
      [local.key, local],
      [savedKey, pending],
    ]);

    const merged = mergeReceived(plannerView(), current, new Set([savedKey]));

    expect(merged.get(local.key)).toBe(local);
    expect(merged.get(savedKey)).toBe(pending);

    const fresh = mergeReceived(plannerView(), current, new Set());
    expect(fresh.get(savedKey)?.columnId).toBe('col_1');
  });

  it('le dernier mode enregistré vient d’une commande encore en brouillon', () => {
    const view = plannerView({
      days: [
        {
          day: PLANNER_DAY,
          columns: [
            plannedColumn({ id: 'a' }),
            plannedColumn({
              id: 'b',
              status: 'placed',
              routing: { ...PLANNER_ROUTING, pickupAddressId: 'pt_old' },
            }),
          ],
        },
      ],
    });

    expect(latestRouting(view)?.pickupAddressId).toBe('pt_labo');
    expect(latestRouting(null)).toBeNull();
  });
});
