import type { EventSupplierView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { organizerOptions } from './event-organizer';

const LFC: EventSupplierView = {
  id: 'lfc',
  name: 'LFC',
  kind: 'workshop',
  account: null,
  archivedAt: null,
};
const OLD: EventSupplierView = {
  ...LFC,
  id: 'old',
  name: 'Ancienne cuisine',
  kind: 'external',
  archivedAt: '2026-12-01T10:00:00.000Z',
};

describe('organizerOptions', () => {
  it('ne propose que les entités en activité', () => {
    expect(organizerOptions([LFC, OLD], null)).toEqual([{ value: 'lfc', label: 'LFC' }]);
    expect(organizerOptions([LFC, OLD], { id: 'lfc', name: 'LFC' })).toHaveLength(1);
  });

  it('garde celle déjà choisie, archivée depuis, et le dit', () => {
    expect(organizerOptions([LFC, OLD], { id: 'old', name: 'Ancienne cuisine' })[1]).toEqual({
      value: 'old',
      label: 'Ancienne cuisine (archivée)',
    });
  });

  it('garde celle déjà choisie tant que la liste n’est pas lue', () => {
    expect(organizerOptions([], { id: 'lfc', name: 'LFC' })).toEqual([
      { value: 'lfc', label: 'LFC' },
    ]);
  });
});
