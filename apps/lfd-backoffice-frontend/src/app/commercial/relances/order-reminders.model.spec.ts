import type { OrderReminderRowView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import {
  byGroup,
  dayOrdersSentence,
  keptWhenHidingNever,
  matchesFilter,
  searchRows,
  orderedByLabel,
} from './order-reminders.model';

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
    subAccounts: null,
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

  describe('un groupe qui ne commande que par ses sous-comptes', () => {
    const served = row({
      subAccounts: { count: 14, orderedForDay: 10, lastOrderAt: '2030-01-01T08:00:00.000Z' },
    });

    it('n’est ni « sans commande » ni « jamais commandé »', () => {
      expect(matchesFilter(served, 'missing', '')).toBe(false);
      expect(matchesFilter(served, 'ordered', '')).toBe(true);
      expect(matchesFilter(served, 'never', '')).toBe(false);
      expect(keptWhenHidingNever(served, 'all')).toBe(true);
    });

    it('se compte à part des clients qui ont commandé', () => {
      const rows = [served, row({ companyId: 's', orderedForDay: true, ordersForDay: 2 })];
      const view = { date: '', today: '', contactWindowDays: 14, offeredOrdersForDay: 0, rows };
      expect(dayOrdersSentence({ ...view, ordersForDay: 2 }, 'demain')).toBe(
        '2 commandes pour demain : 1 client, 1 compte principal par ses sous-comptes',
      );
    });

    it('nomme le sous-compte qui a commandé après l’appel, ou les compte', () => {
      const order = {
        orderId: 'o',
        orderNumber: 'O',
        placedAt: '',
        serviceDay: null,
        origin: 'self_service',
        subAccountName: 'Daria',
        subAccountsSince: 1,
      } as const;
      expect(orderedByLabel(row({ orderAfterContact: order }))).toBe(
        'Commandé par son sous-compte Daria',
      );
      expect(orderedByLabel(row({ orderAfterContact: { ...order, subAccountsSince: 3 } }))).toBe(
        'Commandé par 3 sous-comptes',
      );
    });
  });

  it('garde un client jamais commandé parmi les contactés du jour', () => {
    expect(keptWhenHidingNever(row({}), 'contacted')).toBe(true);
    expect(keptWhenHidingNever(row({}), 'missing')).toBe(false);
  });

  it('trouve un client sans ses accents, et un sous-compte par son principal', () => {
    expect(searchRows([row({ name: 'Épicerie' })], 'epicerie')).toHaveLength(1);
    expect(searchRows([row({ parent: { id: 'g', name: 'Groupe' } })], 'groupe')).toHaveLength(1);
    expect(searchRows([row({})], 'absent')).toHaveLength(0);
  });
});
