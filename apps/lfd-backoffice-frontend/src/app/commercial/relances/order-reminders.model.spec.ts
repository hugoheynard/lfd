import type { OrderReminderRowView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { byGroup, dayOrdersSentence, matchesSearch } from './order-reminders.model';

function row(over: Partial<OrderReminderRowView>): OrderReminderRowView {
  return {
    companyId: 'co',
    reference: 'C-1',
    name: 'Nom',
    status: 'active',
    parent: null,
    contactName: '',
    contactPhone: '',
    contactRole: null,
    contacts: [],
    lastOrderAt: null,
    lastOfferedAt: null,
    lastOrder: null,
    orderedForDay: false,
    ordersForDay: 0,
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

  it('compte les commandes du jour à part des clients, et dit celles sans ligne ici', () => {
    const rows = [
      row({ orderedForDay: true, ordersForDay: 2 }),
      row({ companyId: 'b', orderedForDay: true, ordersForDay: 1 }),
      row({ companyId: 'c' }),
    ];
    const view = { date: '', today: '', contactWindowDays: 14, offeredOrdersForDay: 0, rows };
    expect(dayOrdersSentence({ ...view, ordersForDay: 3 }, 'demain')).toBe(
      '3 commandes pour demain : 2 clients',
    );
    expect(dayOrdersSentence({ ...view, ordersForDay: 5, offeredOrdersForDay: 1 }, 'demain')).toBe(
      '5 commandes pour demain : 2 clients, 1 offerte, 1 de particuliers ou de comptes fermés',
    );
  });

  it('trouve un client sans ses accents, et un sous-compte par son principal', () => {
    expect(matchesSearch(row({ name: 'Épicerie' }), 'epicerie')).toBe(true);
    expect(matchesSearch(row({ parent: { id: 'g', name: 'Groupe' } }), 'groupe')).toBe(true);
    expect(matchesSearch(row({}), 'absent')).toBe(false);
  });
});
