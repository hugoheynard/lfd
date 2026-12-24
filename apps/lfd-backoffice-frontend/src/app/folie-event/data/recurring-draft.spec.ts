import { describe, expect, it } from 'vitest';

import { recurring } from '../__tests__/fixtures';
import {
  NEW_RECURRING,
  NEW_TEMPLATE,
  planOf,
  type RecurringDraft,
  recurringDraftOf,
} from './recurring-draft';

const COMPLETE: RecurringDraft = {
  ...NEW_RECURRING,
  title: { fr: ' Jeudis ', en: '' },
  venueId: 'v_1',
  startsOn: '2030-01-03',
  endsOn: '2030-03-28',
  capacity: 150,
};

describe('recurring-draft', () => {
  it('planOf rend null sur la saisie neuve', () => {
    expect(planOf(NEW_RECURRING, null)).toBeNull();
  });

  it('planOf rend null tant qu’il manque quelque chose', () => {
    expect(planOf(COMPLETE, null)).not.toBeNull();
    const missing: readonly Partial<RecurringDraft>[] = [
      { title: { fr: '  ', en: 'Thursdays' } },
      { venueId: null },
      { startsOn: '' },
      { endsOn: '' },
      { startTime: '' },
      { hours: null },
      { capacity: null },
      { tickets: [{ ...NEW_TEMPLATE, name: { fr: 'Entrée', en: '' }, price: '12,345' }] },
      { tickets: [{ ...NEW_TEMPLATE, name: { fr: '', en: '' } }] },
      { tickets: [{ ...NEW_TEMPLATE, name: { fr: 'Entrée', en: '' }, maxPerOrder: null }] },
      { tickets: [{ ...NEW_TEMPLATE, name: { fr: 'Entrée', en: '' }, vatRate: 'abc' }] },
      { tickets: [{ ...NEW_TEMPLATE, name: { fr: 'Entrée', en: '' }, floor: '1,234' }] },
      { payment: { ...NEW_RECURRING.payment, holdMinutes: 31 } },
    ];
    for (const change of missing) {
      expect(planOf({ ...COMPLETE, ...change }, null)).toBeNull();
    }
  });

  it('planOf compte en minutes ce qui se saisit en heures et en jours', () => {
    expect(
      planOf(
        {
          ...COMPLETE,
          hours: 4.5,
          doors: null,
          pageDaysBefore: 7,
          themeIds: ['t_1'],
          tickets: [
            {
              ...NEW_TEMPLATE,
              name: { fr: 'Entrée', en: '' },
              price: '8,50',
              openDaysBefore: 1,
              closeHoursBefore: 2,
            },
          ],
        },
        null,
      ),
    ).toEqual({
      title: { fr: 'Jeudis' },
      venueId: 'v_1',
      startsOn: '2030-01-03',
      endsOn: '2030-03-28',
      everyWeeks: 1,
      startTime: '18:00',
      durationMinutes: 270,
      doorsMinutesBefore: 0,
      capacity: 150,
      opensMinutesBefore: 10080,
      minimumAge: null,
      entryConditions: null,
      needsSeatingPlan: false,
      sellsAfterStart: false,
      themeIds: ['t_1'],
      ticketTypes: [
        {
          name: { fr: 'Entrée' },
          priceCents: 850,
          quota: null,
          maxPerOrder: 6,
          salesOpenMinutesBefore: 1440,
          salesCloseMinutesBefore: 120,
          vatRatePercent: null,
          floorCents: null,
          ceilingCents: null,
          hidden: false,
        },
      ],
      payment: {
        vatRatePercent: null,
        holdMinutes: 10,
        latePaymentPolicy: 'refund',
        paymentMethods: [],
        cardAccount: null,
      },
    });
  });

  it('recurringDraftOf puis planOf rend le rendez-vous tel qu’il est tenu', () => {
    const view = recurring();
    expect(planOf(recurringDraftOf(view), view.payment)).toEqual({
      title: { fr: 'Jeudis' },
      venueId: 'v_1',
      startsOn: view.startsOn,
      endsOn: view.endsOn,
      everyWeeks: 1,
      startTime: '22:00',
      durationMinutes: 300,
      doorsMinutesBefore: 30,
      capacity: 150,
      opensMinutesBefore: 20160,
      minimumAge: null,
      entryConditions: null,
      needsSeatingPlan: false,
      sellsAfterStart: false,
      themeIds: ['t_1'],
      ticketTypes: [
        {
          id: 'tt_1',
          name: { fr: 'Plein tarif' },
          priceCents: 1250,
          quota: null,
          maxPerOrder: 6,
          salesOpenMinutesBefore: null,
          salesCloseMinutesBefore: 120,
          vatRatePercent: null,
          floorCents: null,
          ceilingCents: null,
          hidden: false,
        },
      ],
      payment: {
        vatRatePercent: null,
        holdMinutes: 10,
        latePaymentPolicy: 'refund',
        paymentMethods: [],
        cardAccount: null,
      },
    });
  });

  it('un tarif garde son identité et ses réglages quand un autre est retiré devant lui', () => {
    const [plein] = recurring().ticketTypes;
    if (plein === undefined) {
      throw new Error('la fixture a un tarif');
    }
    const vip = { ...plein, id: 'tt_2', name: { fr: 'VIP' }, vatRatePercent: 20, hidden: true };
    const draft = recurringDraftOf(recurring({ ticketTypes: [plein, vip] }));
    const plan = planOf({ ...draft, tickets: draft.tickets.slice(1) }, null);
    expect(plan?.ticketTypes).toEqual([
      expect.objectContaining({ id: 'tt_2', vatRatePercent: 20, hidden: true }),
    ]);
  });

  it('choisir un compte accepte la carte sur toutes les dates', () => {
    const payment = { ...COMPLETE.payment, vatRate: '5,5', account: 'compte-a' };
    expect(planOf({ ...COMPLETE, payment }, null)?.payment).toMatchObject({
      vatRatePercent: 5.5,
      cardAccount: 'compte-a',
      paymentMethods: ['card'],
    });
  });
});
