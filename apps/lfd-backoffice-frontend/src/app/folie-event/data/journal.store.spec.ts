import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { ledgerEntity, refusal } from '../__tests__/fixtures';
import { JournalStore } from './journal.store';
import { LedgerService } from './ledger.service';

describe('JournalStore', () => {
  it('garde la liste qu’il avait quand la relecture échoue, et relance l’échec', async () => {
    const entities = vi.fn(async () => [ledgerEntity('le_1')]);
    TestBed.configureTestingModule({
      providers: [JournalStore, { provide: LedgerService, useValue: { entities } }],
    });
    const store = TestBed.inject(JournalStore);
    await store.reload();
    entities.mockRejectedValueOnce(refusal('Panne.'));
    await expect(store.reload()).rejects.toThrow();
    expect(store.entities()).toEqual([ledgerEntity('le_1')]);
  });
});
