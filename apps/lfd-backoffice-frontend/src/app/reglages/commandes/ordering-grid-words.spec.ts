import {
  ORDERING_GRID_COLUMNS,
  ORDERING_GRID_ROWS,
  orderingGridOf,
  type OrderingGridCell,
  type OrderingGridInputs,
  type OrderingGridReason,
} from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { cellSentence, reasonPhrase, settingMarks } from './ordering-grid-words';

/**
 * La grille « Qui commande » en mots : chaque raison codée a sa phrase, et la
 * phrase d'une case dit son état puis ce qui en décide.
 */

const cell = (state: OrderingGridCell['state'], ...reasons: OrderingGridReason[]) => ({
  state,
  reasons,
});

describe('reasonPhrase — chaque kind', () => {
  it('① ouverte et fermée, à la clientèle de la colonne', () => {
    expect(reasonPhrase({ kind: 'opening', effect: 'opens' }, 'pro_online')).toBe(
      'la boutique est ouverte aux pros (①)',
    );
    expect(reasonPhrase({ kind: 'opening', effect: 'closes' }, 'particular_online')).toBe(
      'la boutique est fermée aux particuliers (①)',
    );
  });

  it('② dit le jour en toutes lettres', () => {
    expect(
      reasonPhrase(
        { kind: 'first_service_day', effect: 'conditions', day: '2026-12-03' },
        'pro_online',
      ),
    ).toBe('retraits et livraisons à partir du jeudi 3 décembre seulement (②)');
  });

  it('③ une exemption', () => {
    expect(reasonPhrase({ kind: 'exemption', effect: 'opens' }, 'pro_online')).toBe(
      'une exemption le couvre (③)',
    );
  });

  it('④ proposée ou non', () => {
    expect(reasonPhrase({ kind: 'delivery', effect: 'closes' }, 'particular_online')).toBe(
      'la livraison n’est pas proposée aux particuliers (④)',
    );
    expect(reasonPhrase({ kind: 'delivery', effect: 'opens' }, 'pro_commercial')).toBe(
      'la livraison est proposée aux pros (④)',
    );
  });

  it('⑤ tous, un seul, une partie, aucun', () => {
    const base = { kind: 'pickup_points', closedLabels: [] } as const;
    expect(reasonPhrase({ ...base, effect: 'opens', open: 2, total: 2 }, 'particular_online')).toBe(
      'les 2 points reçoivent les particuliers (⑤)',
    );
    expect(reasonPhrase({ ...base, effect: 'opens', open: 1, total: 1 }, 'pro_online')).toBe(
      'le point reçoit les pros (⑤)',
    );
    expect(
      reasonPhrase(
        { ...base, effect: 'conditions', open: 1, total: 2, closedLabels: ['Atelier'] },
        'particular_online',
      ),
    ).toBe('1 point sur 2 reçoit les particuliers — pas « Atelier » (⑤)');
    expect(
      reasonPhrase(
        { ...base, effect: 'closes', open: 0, total: 1, closedLabels: ['Atelier'] },
        'particular_online',
      ),
    ).toBe('« Atelier » ne reçoit pas les particuliers (⑤)');
    expect(reasonPhrase({ ...base, effect: 'closes', open: 0, total: 3 }, 'pro_online')).toBe(
      'aucun point ne reçoit les pros (⑤)',
    );
    expect(reasonPhrase({ ...base, effect: 'closes', open: 0, total: 0 }, 'pro_online')).toBe(
      'aucun point de retrait (⑤)',
    );
  });

  it('⑥ à chaque porte, ouverte et fermée', () => {
    expect(
      reasonPhrase(
        { kind: 'same_day', effect: 'opens', door: 'public_online' },
        'particular_online',
      ),
    ).toBe('commander pour aujourd’hui est ouvert aux particuliers (⑥)');
    expect(
      reasonPhrase(
        { kind: 'same_day', effect: 'closes', door: 'public_online' },
        'particular_online',
      ),
    ).toBe('commander pour aujourd’hui est fermé aux particuliers (⑥)');
    expect(
      reasonPhrase({ kind: 'same_day', effect: 'closes', door: 'pro_online' }, 'pro_online'),
    ).toContain('il faut « pros » et « pros en ligne » (⑥)');
    expect(
      reasonPhrase({ kind: 'same_day', effect: 'opens', door: 'pro_online' }, 'pro_online'),
    ).toContain('les pros commandent pour aujourd’hui en ligne');
    expect(
      reasonPhrase({ kind: 'same_day', effect: 'opens', door: 'counter' }, 'pro_commercial'),
    ).toContain('l’équipe prend une commande programmée pour aujourd’hui');
    expect(
      reasonPhrase({ kind: 'same_day', effect: 'closes', door: 'counter' }, 'pro_counter'),
    ).toContain('l’équipe ne prend pas de commande programmée pour aujourd’hui');
  });

  it('les règles du code', () => {
    expect(
      reasonPhrase({ kind: 'shop_till_pickup_only', effect: 'closes' }, 'particular_staff'),
    ).toContain('ne se livre pas');
    expect(
      reasonPhrase({ kind: 'offered_may_deliver', effect: 'conditions' }, 'particular_staff'),
    ).toContain('seule une commande offerte peut se livrer');
    expect(
      reasonPhrase({ kind: 'no_shelf_for_particular', effect: 'closes' }, 'particular_staff'),
    ).toContain('n’a pas de vitrine');
    expect(reasonPhrase({ kind: 'public_payer', effect: 'closes' }, 'pro_online')).toBe(
      'un organisme public n’a pas de panier récurrent',
    );
  });

  it('la vitrine, en ligne et par l’équipe', () => {
    expect(reasonPhrase({ kind: 'shelf_online', effect: 'conditions' }, 'pro_online')).toContain(
      'plan du jour arrêté',
    );
    expect(reasonPhrase({ kind: 'shelf_staff', effect: 'conditions' }, 'pro_counter')).toContain(
      'toujours ouvert à l’équipe',
    );
  });

  it('⑧ un point, une partie des points', () => {
    expect(
      reasonPhrase(
        { kind: 'counter_without_stock', effect: 'conditions', open: 1, total: 1 },
        'pro_counter',
      ),
    ).toBe('le point vend aussi sans le stock reçu (⑧)');
    expect(
      reasonPhrase(
        { kind: 'counter_without_stock', effect: 'conditions', open: 2, total: 3 },
        'pro_counter',
      ),
    ).toBe('2 points sur 3 vendent aussi sans le stock reçu (⑧)');
  });

  it('l’heure limite et le panier récurrent', () => {
    expect(reasonPhrase({ kind: 'until_deadline', effect: 'conditions' }, 'pro_online')).toBe(
      'jusqu’à l’heure limite',
    );
    expect(reasonPhrase({ kind: 'recurring_unattended', effect: 'opens' }, 'pro_online')).toContain(
      'sans dérogation',
    );
  });

  it('un réglage non lu se nomme, il ne se dit jamais fermé', () => {
    const phrase = reasonPhrase(
      { kind: 'unread', effect: 'closes', setting: 'delivery' },
      'pro_online',
    );
    expect(phrase).toBe('la livraison (④) n’a pas pu être lue');
    expect(phrase).not.toContain('fermé');
  });
});

describe('settingMarks', () => {
  it('rend les numéros dans l’ordre des raisons, sans doublon, « code » et « heure limite » en mots', () => {
    expect(
      settingMarks(
        cell(
          'conditional',
          { kind: 'opening', effect: 'opens' },
          { kind: 'same_day', effect: 'opens', door: 'pro_online' },
          { kind: 'until_deadline', effect: 'conditions' },
        ),
      ),
    ).toEqual(['①', '⑥', 'heure limite']);
    expect(
      settingMarks(
        cell(
          'code',
          { kind: 'shop_till_pickup_only', effect: 'closes' },
          { kind: 'offered_may_deliver', effect: 'conditions' },
        ),
      ),
    ).toEqual(['code', '④']);
    expect(
      settingMarks(cell('unread', { kind: 'unread', effect: 'closes', setting: 'opening' })),
    ).toEqual(['①', '②']);
  });
});

describe('cellSentence', () => {
  it('« Fermé » : ne dit que ce qui ferme', () => {
    expect(
      cellSentence(
        cell(
          'closed',
          { kind: 'opening', effect: 'opens' },
          { kind: 'delivery', effect: 'closes' },
        ),
        'particular_online',
      ),
    ).toBe('Fermé : la livraison n’est pas proposée aux particuliers (④).');
  });

  it('« Sous condition » : ne dit que la condition', () => {
    expect(
      cellSentence(
        cell(
          'conditional',
          { kind: 'opening', effect: 'opens' },
          {
            kind: 'pickup_points',
            effect: 'conditions',
            open: 1,
            total: 2,
            closedLabels: ['Atelier'],
          },
        ),
        'particular_online',
      ),
    ).toBe('Sous condition : 1 point sur 2 reçoit les particuliers — pas « Atelier » (⑤).');
  });

  it('« Ouvert » : dit tout ce qui ouvre', () => {
    expect(
      cellSentence(
        cell('open', { kind: 'opening', effect: 'opens' }, { kind: 'delivery', effect: 'opens' }),
        'pro_online',
      ),
    ).toBe(
      'Ouvert : la boutique est ouverte aux pros (①) ; la livraison est proposée aux pros (④).',
    );
  });

  it('« règle du code » et « non lu »', () => {
    expect(
      cellSentence(
        cell('code', { kind: 'no_shelf_for_particular', effect: 'closes' }),
        'particular_staff',
      ),
    ).toBe(
      'Fermé par une règle du code : la commande d’un particulier notée par l’équipe n’a pas de vitrine.',
    );
    expect(
      cellSentence(
        cell('unread', { kind: 'unread', effect: 'closes', setting: 'same_day' }),
        'pro_online',
      ),
    ).toBe('Non lu : le jour même (⑥) n’a pas pu être lu.');
  });

  it('« — » : la forme n’existe pas pour cette saisie', () => {
    expect(cellSentence(cell('none'), 'particular_online')).toBe(
      'Cette forme n’existe pas pour cette saisie.',
    );
  });

  it('met en mots toute la grille réelle, sans phrase vide', () => {
    const inputs: OrderingGridInputs = {
      opening: {
        ordersOpenToB2b: true,
        ordersOpenToB2c: false,
        firstServiceDayB2b: '2099-01-01',
        firstServiceDayB2c: null,
      },
      delivery: { openToB2b: true, openToB2c: false },
      sameDay: null,
      points: [{ id: 'a', label: 'Atelier', immediateWithoutStock: true }],
      pointId: null,
      today: '2026-11-29',
    };
    const grid = orderingGridOf(inputs);
    for (const row of ORDERING_GRID_ROWS) {
      for (const column of ORDERING_GRID_COLUMNS) {
        const sentence = cellSentence(grid[row][column], column);
        expect(sentence.length).toBeGreaterThan(3);
        expect(sentence).not.toContain('undefined');
      }
    }
  });
});

describe('pour un client précis', () => {
  const client = {
    kind: 'company',
    audience: 'b2c',
    ordersOpen: false,
    canOrder: true,
    firstServiceDay: null,
    publicPayer: true,
  } as const;

  it('dit l’exemption « pour ce client »', () => {
    expect(
      cellSentence(cell('open', { kind: 'exemption', effect: 'opens' }), 'pro_online', client),
    ).toBe('Ouvert pour ce client : une exemption le couvre (③).');
  });

  it('parle à sa clientèle, même dans une colonne pro', () => {
    expect(reasonPhrase({ kind: 'delivery', effect: 'closes' }, 'pro_online', client)).toBe(
      'la livraison n’est pas proposée aux particuliers (④)',
    );
    expect(reasonPhrase({ kind: 'opening', effect: 'closes' }, 'pro_online', client)).toBe(
      'la boutique ne lui est pas ouverte (①)',
    );
  });

  it('dit le payeur public, et qu’une colonne de l’autre famille ne le concerne pas', () => {
    expect(
      cellSentence(cell('code', { kind: 'public_payer', effect: 'closes' }), 'pro_online', client),
    ).toBe(
      'Fermé pour ce client par une règle du code : un organisme public n’a pas de panier récurrent.',
    );
    expect(cellSentence(cell('none'), 'particular_online', client)).toBe(
      'Cette saisie ne concerne pas ce client.',
    );
  });
});
