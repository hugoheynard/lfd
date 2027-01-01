import { TestBed } from '@angular/core/testing';
import type { InvoiceRecapView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { IssuedInvoicesService } from '../issued-invoices.service';
import { RecapMonths } from './recap-months';

interface Pending {
  readonly month: string;
  readonly entity: string | null;
  readonly answer: () => void;
}

/** Un serveur dont chaque réponse part quand le test le décide. */
function setup(): { months: RecapMonths; pending: Pending[] } {
  const pending: Pending[] = [];
  TestBed.configureTestingModule({
    providers: [
      RecapMonths,
      {
        provide: IssuedInvoicesService,
        useValue: {
          recap: (month: string, entity: string | null): Promise<InvoiceRecapView> =>
            new Promise((resolve) => {
              pending.push({
                month,
                entity,
                answer: () => resolve({ month, rows: [], netTtcCents: 0, unpaidTtcCents: 0 }),
              });
            }),
        },
      },
    ],
  });
  return { months: TestBed.inject(RecapMonths), pending };
}

describe('RecapMonths', () => {
  it('une lecture dépassée par un autre mois est ignorée à son retour', async () => {
    const { months, pending } = setup();
    const first = months.open('2026-10', null);
    const second = months.open('2026-09', null);
    pending[1]?.answer();
    await second;
    pending[0]?.answer();
    await first;

    expect(months.scope()).toBe('2026-09');
    expect(months.oldest()).toBe('2026-09');
    expect(months.loading()).toBe(false);
  });

  it('un mois choisi se lit une fois, pour l’entité demandée', async () => {
    const { months, pending } = setup();
    const opened = months.open('2026-10', 'le_1');
    pending[0]?.answer();
    await opened;
    await months.loadMore();

    expect(pending.map(({ month, entity }) => [month, entity])).toEqual([['2026-10', 'le_1']]);
  });
});
