import type { OrderReminderRowView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { byGroup, matchesSearch } from './order-reminders.model';

function row(over: Partial<OrderReminderRowView>): OrderReminderRowView {
  return {
    companyId: 'co',
    reference: 'C-1',
    name: 'Nom',
    status: 'active',
    parent: null,
    contactName: '',
    contactPhone: '',
    lastOrderAt: null,
    orderedForDay: false,
    expectedOrder: null,
    lastContact: null,
    orderAfterContact: null,
    ...over,
  };
}

describe('la liste des relances', () => {
  it('range chaque sous-compte juste après son principal', () => {
    const group = { id: 'g', name: 'Groupe' };
    const rows = [
      row({ companyId: 'z', name: 'Zinc' }),
      row({ companyId: 's', name: 'Alpage', parent: group }),
      row({ companyId: 'g', name: 'Groupe' }),
      row({ companyId: 'b', name: 'Bistro' }),
    ];
    expect([...rows].sort(byGroup).map((r) => r.name)).toEqual([
      'Bistro',
      'Groupe',
      'Alpage',
      'Zinc',
    ]);
  });

  it('trouve un client sans ses accents, et un sous-compte par son principal', () => {
    expect(matchesSearch(row({ name: 'Épicerie' }), 'epicerie')).toBe(true);
    expect(matchesSearch(row({ parent: { id: 'g', name: 'Groupe' } }), 'groupe')).toBe(true);
    expect(matchesSearch(row({}), 'absent')).toBe(false);
  });
});
