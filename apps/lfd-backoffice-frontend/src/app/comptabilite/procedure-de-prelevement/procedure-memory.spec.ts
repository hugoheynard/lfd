import { TestBed } from '@angular/core/testing';

import { CompanyWrites } from '../../comptes-clients/company-cache/company-writes';
import {
  listKey,
  PROCEDURE_MEMORY_MAX_AGE_MS,
  ProcedureMemory,
  type RememberedList,
} from './procedure-memory';

const LIST: RememberedList = { entities: [], entityId: 'le1', list: null };
const KEY = listKey('le1', false);

describe('la mémoire des écrans du prélèvement', () => {
  let memory: ProcedureMemory;
  beforeEach(() => {
    vi.useFakeTimers();
    memory = TestBed.inject(ProcedureMemory);
  });
  afterEach(() => vi.useRealTimers());

  it('rend la dernière lecture de cette clé, et d’elle seule', async () => {
    await memory.lists.read(KEY, () => Promise.resolve(LIST));
    expect(memory.lists.recall(KEY)).toBe(LIST);
    expect(memory.lists.recall(listKey('le1', true))).toBeNull();
    expect(memory.lists.recall(listKey('le2', false))).toBeNull();
  });

  it('oublie après une écriture de ce poste', async () => {
    await memory.lists.read(KEY, () => Promise.resolve(LIST));
    TestBed.inject(CompanyWrites).record();
    expect(memory.lists.recall(KEY)).toBeNull();
  });

  it('ne garde pas pour bonne une lecture doublée par une écriture', async () => {
    await memory.lists.read(KEY, () => {
      TestBed.inject(CompanyWrites).record();
      return Promise.resolve(LIST);
    });
    expect(memory.lists.recall(KEY)).toBeNull();
  });

  it('oublie passé cinq minutes', async () => {
    await memory.lists.read(KEY, () => Promise.resolve(LIST));
    vi.advanceTimersByTime(PROCEDURE_MEMORY_MAX_AGE_MS);
    expect(memory.lists.recall(KEY)).toBe(LIST);
    vi.advanceTimersByTime(1);
    expect(memory.lists.recall(KEY)).toBeNull();
  });

  it('un échec ne garde rien', async () => {
    await expect(
      memory.lists.read(KEY, () => Promise.reject(new Error('panne'))),
    ).rejects.toThrow();
    expect(memory.lists.recall(KEY)).toBeNull();
  });
});
