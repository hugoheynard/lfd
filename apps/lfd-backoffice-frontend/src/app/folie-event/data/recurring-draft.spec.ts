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
    expect(planOf(NEW_RECURRING)).toBeNull();
  });

  it('planOf rend null tant qu’il manque quelque chose', () => {
    expect(planOf(COMPLETE)).not.toBeNull();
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
    ];
    for (const change of missing) {
      expect(planOf({ ...COMPLETE, ...change })).toBeNull();
    }
  });

  it('planOf compte en minutes ce qui se saisit en heures et en jours', () => {
    expect(
      planOf({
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
      }),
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
      themeIds: ['t_1'],
      ticketTypes: [
        {
          name: { fr: 'Entrée' },
          priceCents: 850,
          quota: null,
          maxPerOrder: 6,
          salesOpenMinutesBefore: 1440,
          salesCloseMinutesBefore: 120,
        },
      ],
    });
  });

  it('recurringDraftOf puis planOf rend le rendez-vous tel qu’il est tenu', () => {
    const view = recurring();
    expect(planOf(recurringDraftOf(view))).toEqual({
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
      themeIds: ['t_1'],
      ticketTypes: [
        {
          name: { fr: 'Plein tarif' },
          priceCents: 1250,
          quota: null,
          maxPerOrder: 6,
          salesOpenMinutesBefore: null,
          salesCloseMinutesBefore: 120,
        },
      ],
    });
  });
});
