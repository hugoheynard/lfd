import { describe, expect, it } from 'vitest';

import { recurring } from '../__tests__/fixtures';
import {
  incompleteParts,
  NEW_RECURRING,
  NEW_SLOT,
  NEW_TEMPLATE,
  planOf,
  type RecurringDraft,
  recurringDraftOf,
} from './recurring-draft';

const SLOT = { ...NEW_SLOT, weekdays: [4], capacity: 150 };
const COMPLETE: RecurringDraft = {
  ...NEW_RECURRING,
  title: { fr: ' Jeudis ', en: '' },
  venueId: 'v_1',
  periods: [{ startsOn: '2030-01-03', endsOn: '2030-03-28' }],
  slots: [SLOT],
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
      { periods: [] },
      { periods: [{ startsOn: '2030-01-03', endsOn: '' }] },
      { exceptions: [{ startsOn: '', endsOn: '2030-01-04' }] },
      { slots: [] },
      { slots: [{ ...SLOT, weekdays: [] }] },
      { slots: [{ ...SLOT, startTime: '' }] },
      { slots: [{ ...SLOT, endTime: '' }] },
      { slots: [SLOT, { ...SLOT, capacity: null }] },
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
          slots: [{ ...SLOT, endTime: '22:30', doors: null, themeIds: ['t_1'] }],
          pageDaysBefore: 7,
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
      posterUrl: null,
      text: null,
      venueId: 'v_1',
      periods: [{ startsOn: '2030-01-03', endsOn: '2030-03-28' }],
      exceptions: [],
      everyWeeks: 1,
      slots: [
        {
          title: null,
          posterUrl: null,
          text: null,
          weekdays: [4],
          startTime: '18:00',
          durationMinutes: 270,
          doorsMinutesBefore: 0,
          capacity: 150,
          themeIds: ['t_1'],
        },
      ],
      opensMinutesBefore: 10080,
      minimumAge: null,
      entryConditions: null,
      needsSeatingPlan: false,
      sellsAfterStart: false,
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

  it('un « sauf » sans dernier jour ne dure qu’un jour, et se relit de même', () => {
    const plan = planOf(
      { ...COMPLETE, exceptions: [{ startsOn: '2030-02-07', endsOn: '' }] },
      null,
    );
    const exceptions = [{ startsOn: '2030-02-07', endsOn: '2030-02-07' }];
    expect(plan?.exceptions).toEqual(exceptions);
    expect(recurringDraftOf({ ...recurring(), exceptions }).exceptions).toEqual([
      { startsOn: '2030-02-07', endsOn: '' },
    ]);
  });

  it('le nom, le texte et l’affiche d’un créneau font l’aller-retour ; vidés, ils partent à null', () => {
    const view = recurring();
    const own = {
      title: { fr: 'Folie Pump', en: 'Pump' },
      posterUrl: 'pump.jpg',
      text: { fr: 'Du muscle.' },
    };
    const club = { posterUrl: 'club.jpg', text: { fr: 'Le club.' } };
    const draft = recurringDraftOf({
      ...view,
      ...club,
      slots: view.slots.map((slot) => ({ ...slot, ...own })),
    });
    const plan = planOf(draft, view.payment);
    expect(plan).toMatchObject({ ...club, slots: [own] });
    const emptied = draft.slots.map((slot) => ({ ...slot, title: { fr: ' ', en: '' } }));
    expect(planOf({ ...draft, slots: emptied }, view.payment)?.slots[0]?.title).toBeNull();
  });

  it('recurringDraftOf puis planOf rend le rendez-vous tel qu’il est tenu', () => {
    const view = recurring();
    expect(planOf(recurringDraftOf(view), view.payment)).toEqual({
      title: { fr: 'Jeudis' },
      posterUrl: null,
      text: null,
      venueId: 'v_1',
      periods: view.periods,
      exceptions: [],
      everyWeeks: 1,
      slots: [
        {
          id: 'slot_1',
          title: null,
          posterUrl: null,
          text: null,
          weekdays: [4],
          startTime: '22:00',
          durationMinutes: 300,
          doorsMinutesBefore: 30,
          capacity: 150,
          themeIds: ['t_1'],
        },
      ],
      opensMinutesBefore: 20160,
      minimumAge: null,
      entryConditions: null,
      needsSeatingPlan: false,
      sellsAfterStart: false,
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

  it('dit dans quel onglet il manque quelque chose', () => {
    expect([...incompleteParts(COMPLETE, null)]).toEqual([]);
    expect([...incompleteParts(NEW_RECURRING, null)]).toEqual(['evenement', 'creneaux']);
    const unnamed = { ...COMPLETE, tickets: [NEW_TEMPLATE] };
    expect([...incompleteParts(unnamed, null)]).toEqual(['billetterie']);
  });
});
