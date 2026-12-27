import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import type { ManualQuotePayload } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { EventsService } from '../../evenements/events.service';
import { NotifyService } from '../../notify.service';
import { ManualInvoiceSubmission } from './manual-invoice-submission';
import { ManualInvoicesService } from './manual-invoices.service';
import { ManualQuotesService } from './manual-quotes.service';

const PAYLOAD: ManualQuotePayload = {
  legalEntityId: 'le1',
  activityId: 'act',
  buyer: { kind: 'company', companyId: 'cmp_1' },
  deliveredOn: '2027-01-12',
  payment: { choice: 'transfer' },
  entries: [],
};

describe('ManualInvoiceSubmission.saveEventQuote', () => {
  it('après un rattachement refusé, réessaie sous la même clé, puis revient à l’événement', async () => {
    const keys: string[] = [];
    const linked: string[] = [];
    const visited: unknown[][] = [];
    let refuse = true;
    TestBed.configureTestingModule({
      providers: [
        { provide: ManualInvoicesService, useValue: {} },
        {
          provide: ManualQuotesService,
          useValue: {
            create: async (_payload: ManualQuotePayload, key: string) => {
              keys.push(key);
              return 'q1';
            },
          } satisfies Pick<ManualQuotesService, 'create'>,
        },
        {
          provide: EventsService,
          useValue: {
            setQuote: async (eventId: string, quoteId: string | null) => {
              if (refuse) throw new Error('refusé');
              linked.push(`${eventId}:${String(quoteId)}`);
            },
          } satisfies Pick<EventsService, 'setQuote'>,
        },
        { provide: NotifyService, useValue: { success: () => {} } },
        {
          provide: Router,
          useValue: {
            navigate: async (...target: unknown[]) => {
              visited.push(target);
              return true;
            },
          },
        },
      ],
    });
    const submission = TestBed.runInInjectionContext(() => new ManualInvoiceSubmission());

    await submission.saveEventQuote('evt_1', PAYLOAD);
    expect(submission.error()).toContain("n'a pas pu être enregistré");
    expect(visited).toEqual([]);

    refuse = false;
    await submission.saveEventQuote('evt_1', PAYLOAD);
    expect(keys[1]).toBe(keys[0]);
    expect(linked).toEqual(['evt_1:q1']);
    expect(visited).toEqual([[['/evenements', 'evt_1'], { queryParams: { onglet: 'devis' } }]]);
  });
});
