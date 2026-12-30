import { describe, expect, it } from 'vitest';

import { procedureRow } from '../__tests__/collection-procedure-fixture';
import { nothingToCollect } from './procedure-list-wording';

/** « Rien à prélever » : ni commande, ni facture libre. */
describe('une clôture ouverte sans commande', () => {
  const open = { phase: 'open', orderCount: 0, batches: [] } as const;

  it('n’a rien à prélever', () => {
    expect(nothingToCollect(procedureRow(open))).toBe(true);
  });

  it('a un fichier à préparer dès qu’une facture libre l’attend', () => {
    expect(nothingToCollect(procedureRow({ ...open, manualInvoiceCount: 1 }))).toBe(false);
  });
});
