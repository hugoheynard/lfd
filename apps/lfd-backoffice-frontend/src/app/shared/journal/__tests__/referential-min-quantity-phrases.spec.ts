import { isJournalFactType, journalPayloadShapes } from '@lfd/backoffice-contracts/journal-facts';
import { describe, expect, it } from 'vitest';

import { renderFact, type FactInput, type RenderedFact } from '../render-fact';

/**
 * **La quantité minimale d'une déclinaison** (`product.min_quantities_changed`,
 * `plan-quantite-minimale.md`, M1) : les deux minimums dits en entier, avant et après.
 */

function on(payload: Record<string, unknown>): FactInput {
  return {
    type: 'product.min_quantities_changed',
    payload,
    subjectType: 'product',
    subjectId: 'product_1',
    actorName: 'Colette Martin',
    actorType: 'staff',
  };
}

function render(input: FactInput): RenderedFact {
  const type = input.type;
  expect(isJournalFactType(type)).toBe(true);
  const shapes = isJournalFactType(type) ? journalPayloadShapes(type) : [];
  expect(shapes.some((shape) => shape.safeParse(input.payload).success)).toBe(true);
  return renderFact(input);
}

const NONE = { followsDefault: false, pro: null, public: null };

describe('la quantité minimale d’une déclinaison', () => {
  it('dit les minimums posés, par clientèle', () => {
    const fact = on({
      subjectLabel: 'Tarte citron',
      variant: { id: 'var_2', name: 'Boîte de 6' },
      minQuantities: { from: NONE, to: { followsDefault: false, pro: 6, public: 2 } },
    });

    expect(render(fact).sentence).toBe(
      'Colette Martin a passé la quantité minimale de la déclinaison Boîte de 6 de « Tarte citron » de aucun minimum à pros : 6, particuliers : 2',
    );
    expect(render(fact).detail).toEqual([]);
  });

  it('dit aussi le multiple de commande quand le fait le porte', () => {
    const fact = on({
      subjectLabel: 'Pain lobster',
      variant: { id: 'var_1', name: 'Pièce' },
      minQuantities: { from: NONE, to: NONE },
      orderMultiples: { from: { pro: null, public: null }, to: { pro: 12, public: null } },
    });

    expect(render(fact).sentence).toContain(
      ', et le multiple de commande de aucun multiple à pros : par 12',
    );
    expect(render(fact).detail).toEqual([]);
  });

  it('dit « suit la déclinaison par défaut »', () => {
    const fact = on({
      subjectLabel: 'Tarte citron',
      variant: { id: 'var_2', name: 'Boîte de 6' },
      minQuantities: { from: NONE, to: { ...NONE, followsDefault: true } },
    });

    expect(render(fact).sentence).toContain('à suit la déclinaison par défaut');
  });
});
