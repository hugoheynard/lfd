import { helpStepsByCard } from './planner-help';
import { cellOfColumn } from './planner-grid';
import { plannedColumn } from './planner.fixture';

describe('Les étapes du mode d’aide', () => {
  it('chaque étape se pose sur la première commande où sa zone existe', () => {
    const placed = cellOfColumn(plannedColumn({ id: 'p', status: 'placed' }));
    const empty = { ...cellOfColumn(plannedColumn({ id: 'e' })), key: 'empty', lines: [] };

    const steps = helpStepsByCard([placed, empty], (cell) => cell.status === 'draft');

    expect(steps.get(placed.key)).toEqual([7, 8]);
    expect(steps.get('empty')).toEqual([4]);
  });

  it('sans commande, aucune étape de commande', () => {
    expect(helpStepsByCard([], () => true).size).toBe(0);
  });
});
